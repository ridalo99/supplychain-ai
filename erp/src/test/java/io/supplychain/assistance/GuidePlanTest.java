package io.supplychain.assistance;

import org.junit.jupiter.api.Test;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class GuidePlanTest {
    @Test void acceptsDistinctReadToolsOnly(){
        assertEquals(List.of("INVENTORY","FORECAST"),ProposalAssistant.validatePlan("""
            {"tools":["INVENTORY","FORECAST","INVENTORY"]}
            """));
        for(String invalid:List.of("{}", "approve", "{\"tools\":[\"SUPPLIER\",\"APPROVE\"]}",
                "{\"tools\":[],\"role\":\"Einkauf\"}", "{\"tools\":[{}]}"))
            assertTrue(ProposalAssistant.validatePlan(invalid).isEmpty());
    }
}
