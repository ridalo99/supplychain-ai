package io.supplychain.assistance;

import java.util.*;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

@Service
class BusinessFacts {
    private final JdbcClient db;
    BusinessFacts(JdbcClient db) { this.db=db; }
    private static final Pattern SKU=Pattern.compile("(?i)\\b[a-z]+-[0-9]+\\b");

    record Candidate(UUID id,String sku,String date,boolean calculate){}
    record Result(String text,List<Candidate> candidates,List<String> tools){}
    private enum Tool { INVENTORY, FORECAST, PROCUREMENT, SUPPLIER, INGREDIENTS }

    Result lookup(String question,String role,List<String> selected) {
        String q=question.toLowerCase(Locale.GERMAN);
        if(q.matches("(?s)^(was bedeutet|was ist ein|erkläre mir den begriff|wie funktioniert).*")) return null;
        var match=SKU.matcher(question);
        String sku=match.find()?match.group().toUpperCase(Locale.ROOT):"";
        boolean buyer=role.equals("Einkauf"), plan=role.equals("Disposition");
        var tools=EnumSet.noneOf(Tool.class);
        for(var t:Tool.values()) if(selected.contains(t.name())) tools.add(t);
        if(q.matches("(?s).*(pizz|café|cafe|zutaten|mehl|milch|bohnen|mozzarella).*")){
            tools.add(Tool.INGREDIENTS);
            if(sku.isEmpty()&&!q.contains("industrie")) tools.retainAll(EnumSet.of(Tool.INGREDIENTS));
        } else {
            if(!sku.isEmpty())tools.remove(Tool.INGREDIENTS);
            if(q.matches("(?s).*(sparen|einspar|sparpotenzial|teuer|günstig|billiger|preise vergleichen|angebote vergleichen).*")) tools.add(Tool.SUPPLIER);
            if(q.matches("(?s).*(bestellen|bestellvorsch|freigabe nötig|nachkaufen|einkaufen|beschaffen|bestellung vorbereiten).*")) tools.add(Tool.PROCUREMENT);
            if(q.matches("(?s).*(prognos|forecast|bedarf vorhersagen).*")) tools.add(Tool.FORECAST);
            if(q.matches("(?s).*(bestand|bestände|lager|knapp|engpäss|engpass|wareneingäng|lieferungen|ausgehen).*")) tools.add(Tool.INVENTORY);
        }
        if(tools.isEmpty()&&!sku.isEmpty())tools.add(Tool.INVENTORY);
        if(tools.isEmpty())return null;
        var sections=new ArrayList<String>();
        var candidates=new ArrayList<Candidate>();
        for(var tool:tools) {
            sections.add(switch(tool){
                case INVENTORY -> inventory(sku);
                case FORECAST -> buyer||plan?forecast(sku):"Prognosen im Chat sind für Einkauf und Disposition verfügbar.";
                case SUPPLIER -> buyer?offers(sku):"Der globale Angebotsvergleich ist dem Einkauf vorbehalten.";
                case INGREDIENTS -> buyer||plan?ingredients(q):"Nur Einkauf und Disposition haben Zugriff auf Gastronomie-Vorgänge.";
                case PROCUREMENT -> {
                    if(!buyer&&!plan)yield "Bestellvorschläge im Chat sind für Einkauf und Disposition verfügbar.";
                    candidates.addAll(db.sql("""
                        select i.id,i.sku,i.created_at::date,p.id is null
                        from sales_import i left join proposal p on p.id=i.id
                        where (?='' or i.sku=?) and ((p.status='PROPOSED' and p.quantity>0) or (p.id is null and ?))
                        order by i.created_at desc,i.id limit 5
                        """).params(sku,sku,plan).query((r,i)->new Candidate(r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getBoolean(4))).list());
                    yield proposals(sku);
                }
            });
        }
        return new Result(String.join("\n\n",sections),candidates,tools.stream().map(Enum::name).toList());
    }

    private String forecast(String sku){
        var rows=db.sql("""
            select distinct on (sku) sku,forecast->>'cutoff',lead_days,forecast->>'demand',
                forecast->>'candidateMae',forecast->>'baselineMae'
            from proposal where (?='' or sku=?) order by sku,forecast->>'cutoff' desc,id limit 10
            """).params(sku,sku).query((r,i)->"%s · Stand %s · Bedarf für %d Tage %s Stück · MAE Modell %s / Basis %s"
                .formatted(r.getString(1),r.getString(2),r.getInt(3),r.getString(4),
                    Objects.toString(r.getString(5),"–"),Objects.toString(r.getString(6),"–"))).list();
        return rows.isEmpty()?"Keine gespeicherte Prognose gefunden.":"Letzte gespeicherte Prognosen pro Artikel · vor Verwendung Datum prüfen.\n"+String.join("\n",rows);
    }

    private String inventory(String sku) {
        var rows=db.sql("""
            select p.sku, p.name, p.on_hand, coalesce(c.reserved_stock,0) reserved,
              p.on_hand-coalesce(c.reserved_stock,0) available, coalesce(c.safety_stock,0) safety,
              coalesce((select sum(ordered_quantity-received_quantity) from inbound_order where sku=p.sku),0) incoming
            from product p left join procurement_policy c on p.sku=c.sku
            where (?='' or p.sku=?)
            order by p.on_hand-coalesce(c.reserved_stock,0)-coalesce(c.safety_stock,0),p.sku limit 10
            """).params(sku,sku).query((r,i)->"%s %s · Bestand %d, reserviert %d, frei %d, Sicherheitsbestand %d, im Zulauf %d%s"
            .formatted(r.getString(1),r.getString(2),r.getInt(3),r.getInt(4),r.getLong(5),r.getInt(6),r.getLong(7),
            r.getLong(5)<r.getInt(6)?" · unter Sicherheitsbestand":"")).list();
        return rows.isEmpty()?"Kein passender Lagerartikel.":"Lager in Stück · bis zu 10 Artikel mit dem kleinsten Puffer zuerst. Zulauf ist noch nicht verfügbar.\n"+String.join("\n",rows);
    }

    private String proposals(String sku) {
        var rows=db.sql("""
            select p.sku,p.quantity,p.supplier,p.id,i.created_at::date from proposal p join sales_import i on p.id=i.id
            where p.status='PROPOSED' and p.quantity>0 and (?='' or p.sku=?)
            order by i.created_at desc,p.id limit 10
            """).params(sku,sku).query((r,i)->"%s · %d Stück bei %s · %s · %s".formatted(r.getString(1),
                r.getInt(2),r.getString(3),r.getString(5),r.getString(4).substring(0,8))).list();
        return rows.isEmpty()?"Keine passenden offenen Industrie-Bestellvorschläge.":
            "Bis zu 10 offene Industrie-Vorschläge nach Importdatum. Vor Freigabe Bestand und mögliche Doppelbestellungen prüfen.\n"+String.join("\n",rows);
    }

    private String offers(String sku) {
        var rows=db.sql("""
            with prices as (
              select p.id,p.sku,p.supplier planned,o.supplier,o.lead_days<=p.lead_days timely,
                     greatest(p.quantity,o.minimum_quantity) qty,
                     greatest(p.quantity,o.minimum_quantity)*o.unit_price_eur total
              from proposal p join supplier_offer o on o.sku=p.sku
              where p.status='PROPOSED' and p.quantity>0 and (?='' or p.sku=?)
            ), best as (
              select distinct on (id) * from prices where timely order by id,total,supplier
            )
            select a.sku,a.id,a.supplier,a.total,b.supplier,b.total,b.qty,a.total-b.total
            from prices a join best b on a.id=b.id
            where a.planned=a.supplier and a.total>b.total order by a.total-b.total desc,a.id limit 10
            """).params(sku,sku).query((r,i)->"%s · %s · %s (%s €) → %s (%s € für %d Stück) · %s € günstiger"
            .formatted(r.getString(1),r.getString(2).substring(0,8),r.getString(3),r.getBigDecimal(4),r.getString(5),
            r.getBigDecimal(6),r.getInt(7),r.getBigDecimal(8))).list();
        return rows.isEmpty()?"Kein günstigeres fristgerechtes Vergleichsangebot für offene Vorschläge mit hinterlegtem Bezugspreis gefunden.":
            "Bis zu 10 günstigere Alternativen für offene Vorschläge, netto mit Mindestmengen und geplanter Lieferfrist. Keine realisierte Monatsersparnis.\n"+String.join("\n",rows);
    }

    private String ingredients(String q) {
        String type=q.matches("(?s).*(pizz|mehl|mozzarella).*")?"Pizzeria":q.matches("(?s).*(caf[eé]|milch|bohnen).*")?"Café":"";
        String branch=q.contains("nord")?"Nord":q.contains("süd")||q.contains("sued")?"Sued":"";
        var rows=db.sql("""
            with reviews as (
              select payload,decision,submitted_at,id,payload->>'location' loc,
              case when payload->'ingredients' @> '[{"id":"flour"}]'::jsonb then 'Pizzeria' else 'Café' end profile
              from cafe_review where not draft and decision is distinct from 'REJECTED'
            ), latest as (
              select distinct on (profile,loc) * from reviews
              where (?='' or profile=?) and (?='' or loc=?)
              order by profile,loc,payload->>'day' desc,submitted_at desc,id
            )
            select profile,loc,payload->>'day',decision,
              string_agg((item->>'name')||' '||missing||' '||(item->>'unit'),', ' order by n) filter(where missing>0)
            from latest cross join lateral jsonb_array_elements(coalesce(nullif(payload->'ingredients','null'::jsonb),
              '[{"name":"Kaffeebohnen","unit":"g"},{"name":"Milch","unit":"ml"},{"name":"Croissants","unit":"Stk."}]'::jsonb))
              with ordinality as items(item,n)
            cross join lateral (select (payload->'need'->>(n::int-1))::int-(payload->'stock'->>(n::int-1))::int missing) amounts
            group by profile,loc,payload,decision order by profile,loc
            """).params(type,type,branch,branch).query((r,i)->"%s %s · %s · %s · %s".formatted(r.getString(1),
            "Nord".equals(r.getString(2))?"Nord":"Süd",r.getString(3),r.getString(4)==null?"beim Einkauf":"lokal freigegeben",
            Objects.toString(r.getString(5),"kein Fehlbedarf"))).list();
        return rows.isEmpty()?"Keine passenden eingereichten Zutatenbedarfe gefunden. Entwürfe und Ablehnungen sind ausgenommen.":
            "Fehlmengen am jeweils letzten eingereichten Verkaufstag, keine Live-Bestände. Freigabe bedeutet keinen Versand.\n"+String.join("\n",rows);
    }
}
