package io.supplychain.sourcing;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class SupplierSearchTest {
    @Test void onlyLinksToHttpsSources() throws Exception {
        var hits=SupplierSearch.results(new ObjectMapper().readTree("""
          {"results":[{"title":"Test","url":"https://example.org","content":"5 EUR/kg"},
           {"url":"javascript:test()"},{"url":"https://user@example.com/"},{"url":"bad url"}]}
          """));
        assertEquals(1,hits.size());
        assertEquals("5 EUR/kg",hits.getFirst().snippet());
    }
}
