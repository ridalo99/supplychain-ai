create table policy_section (
    document text not null,
    version integer not null check (version > 0),
    section integer not null check (section > 0),
    title text not null,
    heading text not null,
    body text not null,
    audience text not null check (audience in ('SHARED', 'PURCHASING')),
    search_text tsvector generated always as (
        setweight(to_tsvector('german', heading), 'A')
        || setweight(to_tsvector('german', title), 'B')
        || setweight(to_tsvector('german', body), 'B')
    ) stored,
    primary key (document, version, section)
);
create index policy_section_fts on policy_section using gin (search_text);

insert into policy_section(document, version, section, title, heading, body, audience) values
('EINKAUF-01', 1, 1, 'Einkaufsrichtlinie', 'Lieferhorizont und verspätete Lieferung',
 'Liegt der erwartete Liefertermin nach dem Lieferhorizont des Vorschlags, deckt das Angebot den Bedarf im betrachteten Zeitraum nicht. Auch ein günstigerer Preis ersetzt keinen rechtzeitigen Zugang. Prüfe rechtzeitige Alternativen, wenn andernfalls eine Fehlmenge entsteht.', 'SHARED'),
('EINKAUF-01', 1, 2, 'Einkaufsrichtlinie', 'Mindestmenge und Nettogesamtpreis',
 'Vergleiche rechtzeitige Angebote anhand des Nettogesamtpreises. Für die Angebotsmenge gilt die größere Menge aus ermitteltem Bedarf und Mindestabnahme. Ein niedriger Stückpreis kann bei höherer Mindestmenge zu höheren Gesamtkosten führen.', 'SHARED'),
('EINKAUF-01', 1, 3, 'Einkaufsrichtlinie', 'Freigabe und Ablehnung von Bestellvorschlägen',
 'Die Einkaufsrolle entscheidet über die Freigabe. Bei der Ablehnung eines offenen Vorschlags ist ein Grund zu erfassen. Der Grund bleibt im Audit-Verlauf für die Revision nachvollziehbar.', 'SHARED'),
('LAGER-01', 1, 1, 'Richtlinie zur Bestandsplanung', 'Sicherheitsbestand und rechtzeitige Wareneingänge',
 'Zum gerundeten Prognosebedarf kommen Sicherheitsbestand und Reservierungen. Der physische Bestand und die offene Restmenge erwarteter Zugänge bis zum Horizont mindern die neue Bestellmenge.', 'SHARED'),
('KONDITIONEN-01', 1, 1, 'Vertraulicher Konditionsvermerk', 'Sonderkondition Einkauf',
 'Die fiktive Sonderkondition SONDERVERMERK-GAMMA ist ausschließlich für den Einkauf bestimmt und darf nur dort eingesehen werden.', 'PURCHASING');
