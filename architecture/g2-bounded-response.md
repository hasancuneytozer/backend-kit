# G2 · MCP HTTP yanıtlarının bayt sınırı

| Salt okunur tüketici | Mevcut davranış | Geçişte tüketicide kalacak sözleşme |
| --- | --- | --- |
| [AO Library MCP](../../agent-observatory/server/library-mcp.mjs) | G1: `readBoundedBytes` ile 1 MiB akış sınırı; `Content-Length` taşmasında ayrıca erken iptal. Aynı timeout sinyali fetch ve okumaya veriliyor. | Kendi `capability_runtime_response_too_large` / `capability_runtime_unavailable` / `capability_runtime_invalid_response` eşlemeleri, katı UTF-8 ve şema kontrolü. |
| [Runtime MCP](../../capability-runtime/src/mcp.mjs) | 1 MiB kontrolü `response.text()` ile bütün gövde okunduktan sonra yapılıyor. Runtime HTTP sunucusunun sınırlı **istek** okuması bu **yanıt** yolunu kapsamıyor. | `RESPONSE_TOO_LARGE` / `TRANSPORT` / `INVALID_RESPONSE`, JSON-RPC zarfı, upstream HTTP hata eşlemesi, çözümleme ve timeout politikası. Fetch ve gövde okuyucusu için aynı sinyal kullanılmalı. |

`readBoundedResponseBytes(response, { maxBytes, signal })` ortak yanıt yoludur. Geçerli ondalık `Content-Length` sınırı aşıyorsa gövdeyi okumadan reddeder. Başlık yoksa, kullanılamazsa veya düşükse ölçülen bayt sınırı yine uygulanır. Taşma `payload_too_large`, iptal `aborted`, gövde yokluğu `missing_body` üretir. Erken iptal en iyi gayretle yapılır; iptalin tamamlanması beklenmez. Mevcut `readBoundedBytes` çağrıları ve erken çıkış davranışı değişmez. Yardımcı yalnız bayt döner; hata eşlemesi, `toPublicError`, `healthSnapshot` ve HTTP durum politikası değişmez.

`test/response.test.js`, iki tüketicinin 1 MiB bütçesinde ortak byte/iptal davranışını paket girişinden doğrular. Gerçek tüketici entegrasyonu, paket yayını ve sürüm geri dönüşü bu teslimin parçası değildir.
