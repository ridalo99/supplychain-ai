package io.supplychain.delivery;

/** Translates one approved proposal into an external order reference. */
interface OrderGateway {
    String send(Delivery.Order order);
}
