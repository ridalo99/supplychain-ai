package io.supplychain.inventory;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/inventory")
class InventoryApi {
    private final Inventory inventory;

    InventoryApi(Inventory inventory) {
        this.inventory = inventory;
    }

    @GetMapping
    Inventory.Catalog catalog(@RequestParam(defaultValue = "") @Size(max = 100) String q,
                              @RequestParam(defaultValue = "false") boolean openOnly,
                              @RequestParam(defaultValue = "1") @Min(1) int page) {
        return inventory.catalog(q, openOnly, page);
    }

    @GetMapping("/{sku}")
    Inventory.Detail detail(@PathVariable String sku) {
        return inventory.detail(sku);
    }
}
