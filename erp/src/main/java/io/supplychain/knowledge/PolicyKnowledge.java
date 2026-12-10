package io.supplychain.knowledge;

import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

@Service
public class PolicyKnowledge {
    private final JdbcClient db;

    PolicyKnowledge(JdbcClient db) {
        this.db = db;
    }

    public record Source(String document, int version, int section, String title, String heading, String body) {}

    public List<Source> find(String question, boolean purchasing) {
        return db.sql("""
            with terms as (
                select to_tsquery('german',
                    coalesce(string_agg(quote_literal(term), ' | '), '')) as query
                from unnest(tsvector_to_array(to_tsvector('german', :question))) as term
            )
            select document, version, section, title, heading, body
            from policy_section cross join terms
            where (audience = 'SHARED' or :purchasing)
              and search_text @@ query
            order by ts_rank_cd(search_text, query) desc, document, version desc, section
            limit 4
            """)
            .param("question", question).param("purchasing", purchasing)
            .query(Source.class).list();
    }

    public Optional<Source> read(String document, int version, int section, boolean purchasing) {
        return db.sql("""
            select document, version, section, title, heading, body
            from policy_section
            where document = ? and version = ? and section = ?
              and (audience = 'SHARED' or ?)
            """).params(document, version, section, purchasing).query(Source.class).optional();
    }
}
