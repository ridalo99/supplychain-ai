package io.supplychain.imports;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class SalesImportsTest {
    private static final LocalDate TODAY = LocalDate.of(2025, 9, 5);
    private static final LocalDate FIRST = LocalDate.of(2025, 9, 1);

    @Test
    void reportsTheFirstMissingCalendarDay() {
        var days = List.of(day(FIRST), day(FIRST.plusDays(2)));
        var error = assertThrows(ResponseStatusException.class, () -> SalesImports.validateTimeline(days, TODAY));
        assertEquals("Der 02.09.2025 fehlt. Ergänze einen Eintrag, bei keinem Absatz mit 0 Stück.", error.getReason());
    }

    @Test
    void distinguishesDuplicateFromUnorderedDays() {
        var duplicate = assertThrows(ResponseStatusException.class,
            () -> SalesImports.validateTimeline(List.of(day(FIRST), day(FIRST)), TODAY));
        assertEquals("Der 01.09.2025 kommt doppelt vor. Pro Tag ist genau ein Eintrag nötig.", duplicate.getReason());
        var unordered = assertThrows(ResponseStatusException.class,
            () -> SalesImports.validateTimeline(List.of(day(FIRST.plusDays(1)), day(FIRST)), TODAY));
        assertEquals("Der 01.09.2025 steht nicht in Datumsreihenfolge. Sortiere die Einträge aufsteigend.",
            unordered.getReason());
    }

    @Test
    void acceptsCompletedZeroSalesAndRejectsAnUnfinishedDay() {
        assertDoesNotThrow(() ->
            SalesImports.validateTimeline(List.of(day(FIRST), day(FIRST.plusDays(1))), TODAY));
        var error = assertThrows(ResponseStatusException.class,
            () -> SalesImports.validateTimeline(List.of(day(TODAY)), TODAY));
        assertEquals("Der 05.09.2025 liegt außerhalb der abgeschlossenen Kalendertage. Entferne den Eintrag.",
            error.getReason());
    }

    private SalesImports.Day day(LocalDate date) {
        return new SalesImports.Day(date, 0);
    }
}
