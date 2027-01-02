package io.supplychain.assistance;

import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;

@RestController
class Dashboard {
    private final JdbcClient db;
    private final ProposalAssistant assistant;
    Dashboard(JdbcClient db,ProposalAssistant assistant){this.db=db;this.assistant=assistant;}

    @GetMapping("/api/dashboard")
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> data(Authentication user){
        boolean buyer=user.getAuthorities().stream().anyMatch(a->a.getAuthority().equals("ROLE_APPROVER"));
        boolean food=buyer||user.getAuthorities().stream().anyMatch(a->a.getAuthority().equals("ROLE_PLANNER"));
        var result=new LinkedHashMap<String,Object>();
        var first=YearMonth.now(ZoneOffset.UTC).minusMonths(11).atDay(1);
        result.put("months",db.sql("""
            with calendar as (
              select generate_series(cast(? as date)::timestamp,cast(? as date)::timestamp,interval '1 month') as m
            ), orders as (
              select date_trunc('month',a.occurred_at at time zone 'UTC') m,count(*) approvals,
                sum(p.quantity) units,count(o.sku) priced,sum(p.quantity*o.unit_price_eur) cost
              from audit a join proposal p on p.id=a.proposal_id
              left join supplier_offer o on o.sku=p.sku and o.supplier=p.supplier
              where a.action='APPROVED' group by 1
            ), gastro as (
              select date_trunc('month',decided_at at time zone 'UTC') m,
                count(*) filter(where payload->'ingredients' @> '[{"id":"flour"}]'::jsonb) pizza,
                count(*) total from cafe_review where decision='APPROVED' and not draft and ? group by 1
            )
            select to_char(c.m,'YYYY-MM') period,coalesce(approvals,0) approvals,coalesce(units,0) units,
              case when ? then cost end cost,case when ? then coalesce(priced,0) end priced,
              case when ? then coalesce(pizza,0) end pizza,case when ? then coalesce(total-pizza,0) end cafe
            from calendar c left join orders using(m) left join gastro using(m) order by c.m
            """).params(first,first.plusMonths(11),food,buyer,buyer,food,food).query().listOfRows());
        result.put("stock",db.sql("""
            select p.sku,p.name,p.on_hand physical,p.on_hand-coalesce(c.reserved_stock,0) available,
              coalesce(c.safety_stock,0) safety,coalesce(i.late,0) late,
              case when ? then p.on_hand*o.unit_price_eur end valuation
            from product p left join procurement_policy c using(sku)
            left join supplier_offer o on o.sku=p.sku and o.supplier=p.supplier
            left join (select sku,sum(ordered_quantity-received_quantity) late from inbound_order
              where expected_on<current_date and received_quantity<ordered_quantity group by sku) i on i.sku=p.sku
            order by late desc,p.sku
            """).param(buyer).query().listOfRows());
        result.put("vendors",db.sql("""
            select p.supplier,count(*) orders,sum(i.ordered_quantity) ordered,sum(i.received_quantity) received,
              count(*) filter(where i.expected_on<current_date and i.received_quantity<i.ordered_quantity) overdue
            from inbound_order i join proposal p on p.id=i.source_proposal where p.status='SENT'
            group by p.supplier order by overdue desc,orders desc,p.supplier
            """).query().listOfRows());
        result.put("forecasts",db.sql("""
            select distinct on (sku) sku,forecast->>'cutoff' cutoff,
             (forecast->>'candidateMae')::numeric candidate,(forecast->>'baselineMae')::numeric baseline
            from proposal order by sku,forecast->>'cutoff' desc,id
            """).query().listOfRows());
        if(buyer)result.put("savings",db.sql("""
            select p.sku, left(p.id::text,8) ref,b.supplier,
              greatest(p.quantity,a.minimum_quantity)*a.unit_price_eur-b.net potential
            from proposal p join supplier_offer a on a.sku=p.sku and a.supplier=p.supplier
            join lateral (select supplier,greatest(p.quantity,minimum_quantity)*unit_price_eur net
              from supplier_offer where sku=p.sku and lead_days<=p.lead_days order by net,supplier limit 1) b on true
            where p.status='PROPOSED' and p.quantity>0 and greatest(p.quantity,a.minimum_quantity)*a.unit_price_eur>b.net
            order by potential desc,p.id limit 5
            """).query().listOfRows());
        return result;
    }

    @PostMapping("/api/dashboard/summary")
    Map<String,String> summary(Authentication user){
        var info=data(user);
        var stock=(List<?>)info.get("stock");
        var months=(List<?>)info.get("months");
        long count=months.stream().mapToLong(m->((Number)((Map<?,?>)m).get("approvals")).longValue()).sum();
        long late=stock.stream().mapToLong(m->((Number)((Map<?,?>)m).get("late")).longValue()).sum();
        long low=stock.stream().map(m->(Map<?,?>)m).filter(m->
            ((Number)m.get("available")).longValue()<=((Number)m.get("safety")).longValue()).count();
        String facts="Industriefreigaben in den letzten zwölf Kalendermonaten: "+count
            +". Überfällige Stück: "+late+". Artikel am oder unter dem Sicherheitsbestand: "+low+".";
        String advice=late>0?"Überfällige Wareneingänge mit den Lieferanten abgleichen.":
            low>0?"Offene Bestellungen vor dem Nachbestellen prüfen.":"Aktuell keine Bestands- oder Lieferwarnungen.";
        String choice=assistant.explainBusiness(
            "Wähle die dringendste Aktion. Antworte nur mit einem Wort: LIEFERUNG bei überfälligen Mengen, sonst BESTAND bei knappen Artikeln, sonst BEOBACHTEN.", facts,false);
        String expected=late>0?"LIEFERUNG":low>0?"BESTAND":"BEOBACHTEN";
        boolean agreed=choice!=null && expected.equalsIgnoreCase(choice.strip());
        return Map.of("text",facts+" "+(agreed?"Lokale KI empfiehlt: ":"ERP-Empfehlung: ")+advice);
    }
}
