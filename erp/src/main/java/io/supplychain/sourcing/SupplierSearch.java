package io.supplychain.sourcing;

import com.fasterxml.jackson.databind.JsonNode;
import java.net.URI;
import java.time.Duration;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class SupplierSearch {
    private final RestClient client;
    SupplierSearch(){
        var factory=new JdkClientHttpRequestFactory(java.net.http.HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3)).followRedirects(java.net.http.HttpClient.Redirect.NEVER).build());
        factory.setReadTimeout(Duration.ofSeconds(7));
        client=RestClient.builder().baseUrl("https://api.tavily.com").requestFactory(factory).build();
    }
    record Hit(String title,String url,String snippet){}
    @GetMapping("/api/suppliers/search")
    List<Hit> search(@RequestParam String q){
        if(q.isBlank()||q.length()>200)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        try{
            var response=client.post().uri("/search")
                .header("X-Tavily-Access-Mode","keyless")
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .body(Map.of("query",q.strip(),"search_depth","basic","max_results",8))
                .retrieve().body(JsonNode.class);
            if(response==null || !response.path("results").isArray())
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
            return results(response);
        }catch(RestClientResponseException ex){
            if(ex.getStatusCode().value()==429 || ex.getResponseBodyAsString().contains("rate_limit_exceeded"))
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
        }catch(RestClientException ex){throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);}
    }
    static List<Hit> results(JsonNode response){
        var hits=new ArrayList<Hit>();
        if(response!=null)for(var row:response.path("results")){
            try {
                var url=URI.create(row.path("url").asText(""));
                if("https".equals(url.getScheme())&&url.getHost()!=null&&url.getUserInfo()==null)
                    hits.add(new Hit(row.path("title").asText(url.getHost()),url.toString(),row.path("content").asText("")));
            } catch(IllegalArgumentException ignored){}
        }
        return hits;
    }
}
