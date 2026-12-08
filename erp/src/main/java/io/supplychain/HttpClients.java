package io.supplychain;

import java.time.Duration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

public final class HttpClients {
    private HttpClients() {}

    public static RestClient internal(RestClient.Builder builder, String url) {
        return internal(builder, url, Duration.ofSeconds(3));
    }

    public static RestClient internal(RestClient.Builder builder, String url, Duration readTimeout) {
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(2));
        factory.setReadTimeout(readTimeout);
        return builder.baseUrl(url).requestFactory(factory).build();
    }
}
