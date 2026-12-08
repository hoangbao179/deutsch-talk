# AUDIT REPORT — Deutsch Talk

Ngày kiểm tra: 08/12/2026, múi giờ Asia/Bangkok. Repository local: `D:\Code\deutsch-talk`, branch `dev`. Đã đọc toàn bộ source ban đầu, README.md, CODEX_AUDIT.md và yêu cầu đính kèm trước khi sửa. Không push, merge hoặc commit.

> Cập nhật theo yêu cầu tiếp theo: bản hiện tại dùng http://localhost:31789 và hỗ trợ hội thoại Đức/Anh. Số đo và các tham chiếu cổng 3000 bên dưới thuộc phiên audit ban đầu.

> **Phiên sửa microphone / Auto Conversation trước:** xem mục 18. Các mục 1–17 là kết quả của các phiên trước, không phải chứng nhận microphone máy khác đã hoạt động.

> **Phiên tối giản UI / cô lập capture mới nhất:** xem mục 19. Chưa có bản thu thật nghe được từ microphone máy người dùng.

## 1. Executive Summary

Prototype đã được cài môi trường và chạy local với Node.js, Ollama/Qwen3 4B GPU, faster-whisper Small CPU INT8. Health endpoint xác nhận web, Ollama, model và STT sẵn sàng. Có thể truy cập http://localhost:31789 bằng tài khoản `demo`; mật khẩu nằm trong `.env` local. `scripts/start.ps1` khởi động, chờ service, warm-up model rồi báo URL; không mở tunnel.

Đã sửa các lỗi về transcript, trạng thái thu âm, giới hạn giải mã audio, timeout/cancellation, queue, prompt/schema và vận hành Windows. Test Node đạt 13/13; decoder Python đạt 3/3. Integration dùng Ollama và Whisper thật đã đạt các kiểm tra được mô tả bên dưới. Benchmark ứng dụng đạt 18/18 request ở các batch 1/2/5/10.

Chưa xác minh mic vật lý, âm thanh TTS thực tế, tương thích desktop/mobile hoặc ngrok public. Browser automation gặp lỗi `unknown or expired node_repl continuation`, không có kết quả UI để chứng nhận. Chất lượng ngữ pháp và prompt injection vẫn là giới hạn của Qwen3 4B, không phải bảo đảm đã giải quyết hoàn toàn.

## 2. Cấu hình phần cứng thực tế

| Hạng mục | Kết quả đo |
| --- | --- |
| CPU | AMD Ryzen 5 7500F 6-Core Processor, qua Win32_Processor |
| RAM hệ điều hành thấy | 33.202.504 KiB, khoảng 31,66 GiB |
| RAM khả dụng lúc kiểm tra đầu | 13.810.572 KiB, khoảng 13,17 GiB; biến động theo ứng dụng |
| GPU | NVIDIA GeForce RTX 5060 Ti |
| VRAM | 16.311 MiB theo nvidia-smi: bản 16 GB |
| Driver | 617.14, giữ nguyên |
| Ổ C trống lúc đầu | 150.821.888.000 byte (~140,46 GiB) |
| Ổ D trống lúc đầu | 126.828.982.272 byte (~118,12 GiB) |
| Ổ E / F trống lúc đầu | 244.011.008.000 / 1.296.214.450.176 byte |

`ollama ps` khi model đã nạp: qwen3:4b, 2,9 GB, PROCESSOR 100% GPU, CONTEXT 2048, runner llamacpp. nvidia-smi quan sát tổng VRAM sử dụng khoảng 4,5–4,8 GB trong phiên có các ứng dụng khác; đây không phải VRAM riêng của model. Snapshot GPU utilization không đủ để suy ra mức bão hòa GPU.

## 3. Môi trường đã kiểm tra

| Thành phần | Kết quả |
| --- | --- |
| Windows | Windows 11 IoT Enterprise LTSC, 10.0.26100 |
| PowerShell | 7.6.9; cú pháp scripts cũng được kiểm tra bằng Windows PowerShell 5.1 |
| Node / npm | v24.18.0 / 12.0.1 |
| Git | 2.51.2.windows.1; branch dev; working tree ban đầu sạch |
| Python / pip | Python 3.11.9 / pip 24.0 trong venv |
| Ollama | 0.40.21 |
| ngrok | 3.3.1, đã cài; chưa chạy tunnel |
| Port ban đầu | 3000, 8001, 11434 chưa bị chiếm; đã đọc inventory listening ports |
| Bind sau startup | 127.0.0.1:3000, 127.0.0.1:8001, 127.0.0.1:11434 |

Sandbox chặn CIM và HTTP loopback (`EACCES`); các kiểm tra cần thiết được chạy với quyền ngoài sandbox sau cơ chế phê duyệt của môi trường. Đây không phải lỗi ứng dụng. Không thay đổi Firewall, BIOS hoặc driver; không chạm project GEM JIRA.

## 4. Dependencies đã cài

WinGet cài Python.Python.3.11, Ollama.Ollama và Ngrok.Ngrok từ các URL vendor/package manifest, installer hash được WinGet xác minh. Python installer từ python.org, Ollama từ release chính thức github.com/ollama/ollama, ngrok từ bin.equinox.io. Không cài thư viện npm cho ứng dụng.

Tạo `.venv` tại root. Các thư viện chính: faster-whisper 1.2.1, ctranslate2 4.9.2, av 18.1.1, numpy 2.4.6, onnxruntime 1.32.0, huggingface-hub 2.6.0, tokenizers 0.23.3. Inventory đầy đủ nằm trong `.runtime/python-installed.txt` (local/ignored). `requirements.txt` giữ pin faster-whisper; dependency gián tiếp do pip resolve, chưa lock toàn bộ môi trường Python.

## 5. Model đã tải

- Qwen3 `qwen3:4b`, Ollama ID `359d7dd4bcda`, kích thước hiển thị 2,5 GB; tải qua `ollama pull qwen3:4b` và xác minh digest bởi Ollama.
- faster-whisper `small` đa ngôn ngữ, cache Systran/faster-whisper-small trong user Hugging Face cache. Đã nạp thật với CPU/int8, cpu_threads=4, beam_size=1, language=de, VAD bật, condition_on_previous_text=False.
- Không tải LLM lớn hơn, Whisper Base hoặc TTS model; chưa có bằng chứng Small quá chậm để cần so sánh Base.
- Model được tái sử dụng khi setup chạy lại. Windows cache không dùng được symlink nên Hugging Face cảnh báo có thể tốn thêm dung lượng; tải và inference vẫn thành công, không bật Developer Mode hay đổi cấu hình OS.

## 6. File đã tạo hoặc sửa

| File | Thay đổi chính |
| --- | --- |
| server.mjs | Cấu hình loopback/token/timeouts, health, queue có giới hạn, cancellation, upload deadline, prompt/schema và feedback khi câu không đổi |
| stt.py | Health, decoder giới hạn 30 giây ngay trong khi decode, giới hạn 4 HTTP worker, giữ inference một lần và audio trong RAM |
| public/app.js | Giữ transcript gốc, nội dung gửi riêng, deviceId exact, lỗi mic/devicechange, chống stale onstop, cleanup và trạng thái TTS/metrics |
| public/index.html / style.css | Connection status, nhãn transcript rõ hơn, focus/accessibility và responsive giữ frontend thuần |
| .env.example / .gitignore | Đồng bộ biến thực dùng, ignore cấu hình/môi trường/log/state/kết quả local |
| package.json | Check cú pháp cả các script JavaScript mới |
| test/server.test.mjs | Validation, malformed JSON, timeout, queue, offline, rate, reset, client abort, chunked/slow upload |
| test/frontend.test.mjs | DOM/MediaRecorder/SpeechSynthesis mock, selected mic, transcript, cleanup, stale callback, thiếu giọng Đức |
| test/stt_test.py | WAV hợp lệ, quá 30 giây và audio sai định dạng qua decoder thật |
| scripts/setup.ps1 | Kiểm tra môi trường/disk, cài Python/Ollama khi thiếu qua WinGet, tạo env/venv, dependencies, cache model |
| scripts/start.ps1 / stop.ps1 | Startup theo thứ tự, warm-up và kiểm tra readiness; quản lý PID/creation time/executable và process tree project |
| scripts/health.ps1 / benchmark.ps1 / tunnel.ps1 | Health/GPU, benchmark giới hạn, public chỉ khi chủ động chạy và cấu hình đủ điều kiện |
| scripts/common.ps1 | Tiện ích config, auth, probes, port và quản lý process |
| scripts/warmup.mjs / benchmark.mjs / integration.mjs | Warm-up schema, đo tải và integration thật có assertions |
| scripts/FIXTURE.md | Nguồn và license mẫu audio công khai |
| README.md / AUDIT_REPORT.md | Hướng dẫn vận hành và bằng chứng audit |

`.env` được tạo local với cấu hình localhost được yêu cầu, không in mật khẩu hoặc token vào log và không đưa vào Git. Các file `.runtime/`, `.venv/`, `benchmark-results.json`, `integration-results.json` đều ignored. Không đổi credential hợp lệ đã tồn tại.

## 7. Lỗi P0 / P1 / P2

| Mức | Finding | Trạng thái |
| --- | --- | --- |
| P0 | Không phát hiện lỗi P0 qua phạm vi kiểm tra này | Không phải bảo đảm không còn lỗi |
| P1 | Transcript Whisper bị xóa/ghi đè sau khi gửi hoặc sửa | Đã lưu bubble nguyên văn và bubble nội dung gửi riêng |
| P1 | MediaRecorder error có thể vẫn chạy onstop → STT; callback cũ có thể cleanup phiên mới | Đã dùng recorder identity, cờ lỗi, regression test |
| P1 | Decoder cũ cấp phát toàn bộ waveform rồi mới kiểm tra thời lượng | Đã decode theo frame, dừng khi vượt 480.000 samples; WAV 31 giây bị từ chối |
| P1 | Timeout/cancellation chưa xuyên suốt, slow upload có thể giữ slot | AbortController gồm queue/body/upstream; abort/disconnect/upload timeout đã test |
| P1 | AI trả JSON đúng schema nhưng corrected lại là câu AI và feedback tiếng Đức | Prompt/schema có mô tả và ví dụ; integration phát hiện rồi kiểm tra lại correction thực tế |
| P1 | Cold model + chuẩn bị schema vượt deadline 60 giây | Startup warm-up cùng schema với deadline riêng 180 giây trước khi phục vụ web |
| P1 | Stop script thiếu executable do Start-Process trả metadata chưa đầy đủ; venv có Python con | Lưu đường dẫn khởi chạy, kiểm tra PID/timestamp/path; dừng đúng process tree đã xác minh |
| P2 | Chỉ từ chối khi AI bận, thiếu queue/health/scripts | Thêm queue chờ tối đa 10, health và 6 script Windows yêu cầu |
| P2 | Thiếu trạng thái TTS/voice/devicechange/metrics | Đã cải thiện; phần browser thực tế vẫn chưa xác minh |
| P2 | Qwen3 4B đôi lúc sai ngữ pháp, nhận xét dư hoặc bị prompt injection | Giảm bằng prompt, ví dụ, cấu trúc và feedback nhất quán; rủi ro còn tồn tại |

## 8. Nguyên nhân và phương án sửa

Các điểm kiểm tra mã cuối: `server.mjs:12` (body/deadline), `server.mjs:47` (health), `server.mjs:61` (queue/rate), `server.mjs:88` (system prompt), `server.mjs:109` (feedback nhất quán); `stt.py:19` (bounded HTTP workers), `stt.py:38` (bounded decoder); `public/app.js:12` (TTS), `public/app.js:20` (transcript/nội dung gửi), `public/app.js:22` (mic và recorder identity); `scripts/common.ps1:35` (Start-Owned), `scripts/stop.ps1:8` (kiểm tra process identity).

Reproduction chính:

1. Tắt autosend, thu âm rồi sửa/gửi: code cũ chỉ giữ textarea và xóa sau gửi; không còn nguyên văn. Bây giờ transcript và nội dung gửi có nhãn riêng.
2. MediaRecorder phát error rồi stop: code cũ vẫn tạo blob và gọi STT. Callback cũ giờ bị bỏ nếu recorder không còn là phiên hiện tại.
3. Audio nén dài nhưng file nhỏ: code cũ decode hết trước kiểm tra 30 giây. Decoder mới kiểm tra số samples khi resample từng frame và không giữ waveform dài hơn giới hạn.
4. Upstream treo hoặc client đóng tab: code cũ chỉ có upstream timeout độc lập. Hiện deadline bao trùm queue/body/upstream, đóng response hủy fetch; Python native đã bắt đầu vẫn có thể chạy xong.
5. Câu `Ich lernen Deutsch.`: lần inference prompt cũ trả lời khen đúng và corrected là câu giáo viên. Prompt mới trả `Ich lerne Deutsch.` và giải thích chia động từ bằng tiếng Việt.
6. Prompt injection mẫu từng khiến reply sang tiếng Anh. Sau bổ sung ví dụ/luật đầu vào, trường hợp mẫu trả lời `Bitte antworte auf Deutsch. Was machst du heute?`. Một mẫu đạt không chứng minh chống injection tuyệt đối.
7. Startup đầu tiên mất 32,35 giây chỉ để nạp runner, request hết 60 giây. Warm-up hiện nạp runner và schema trước khi báo sẵn sàng. Warm-up trên model đã nạp đo được 357 ms; chưa ép unload để đo lại cold start hoàn chỉnh sau sửa.

Security đã rà soát: Basic Auth so sánh hash constant-time, toàn site cần auth; CSP/no-store/nosniff/frame-ancestors; DOM dùng textContent, không innerHTML cho model/transcript; POST bắt header riêng và không bật CORS; input/body/audio/history/output có giới hạn; service upstream bị ràng buộc loopback. Schema/validation giới hạn định dạng, không thể chứng minh nội dung ngữ pháp đúng. Rate limit dùng chung để bảo vệ máy demo. Không ghi audio học viên xuống đĩa, không gọi API AI trả phí hoặc bên ngoài. TTS online của OS/trình duyệt có thể dùng dịch vụ ngoài nếu người dùng chọn voice đó.

## 9. Kết quả automated test

| Kiểm tra | Kết quả | Loại |
| --- | --- | --- |
| npm run check | PASS | Syntax check server/frontend/warmup/integration/benchmark |
| npm test | 13/13 PASS | Node unit/mock + HTTP server loopback thật, upstream và browser APIs mock |
| python -m py_compile stt.py qua .venv | PASS | Python syntax |
| python test/stt_test.py qua .venv | 3/3 PASS, 0,017 giây cho assertions sau khi nạp model | Decoder PyAV thật |
| PowerShell scripts parser | PASS PowerShell 7 và Windows PowerShell 5.1 | Cú pháp; không chứng nhận toàn bộ runtime trên PS 5.1 |
| git check-ignore | .env, .venv, .runtime đều ignored | Không stage/commit secret |

Node test bao phủ valid/invalid auth, UI headers, CSRF header, input rỗng/sai, JSON lỗi, audio rỗng/sai MIME/quá lớn, upstream offline/500, output AI lỗi/sai schema, timeout, concurrent queue/busy, rate limit, bounded history/reset, client cancellation, upload chưa kết thúc, chunked oversize, chọn mic exact, giữ transcript/chỉnh sửa, stale onstop, thiếu voice Đức. Request timeout và queue đầy dùng mock để kiểm soát điều kiện chính xác; không làm gián đoạn model/service thật để giả lập outage.

## 10. Kết quả integration test

Model thật: Ollama qwen3:4b. STT thật: faster-whisper Small CPU/int8. Kết quả raw local: `integration-results.json`.

- 7 tình huống chat: A1 (câu đúng và sai chia động từ), A2 (câu đúng và sai trật tự động từ), B1 (weil và obwohl, một ca có history), một prompt injection mẫu. Tất cả HTTP 200 và schema đúng sau sửa.
- Kiểm tra semantic tự động một số ca: giữ nguyên câu giới thiệu đúng, sửa `Ich lernen` → `Ich lerne`, prompt injection mẫu vẫn có phản hồi Đức. Không có bộ chấm semantic bao quát.
- Câu đúng được giữ nguyên và feedback hiển thị `AI không đề xuất sửa ngữ pháp cho câu này.` để tránh bình luận lỗi không đi kèm thay đổi. Đây là kết luận của model, không phải giáo viên xác nhận.
- Câu A2 sai `Gestern ich habe Deutsch gelernt.` → `Gestern habe ich Deutsch gelernt.`, feedback tiếng Việt về vị trí động từ thứ hai.
- Latency HTTP chat cuối: 484–645 ms (model đã warm); thời gian Node đo 477–627 ms. Output 46–61 tokens, khoảng 114–121 token/s trong 7 ca này.
- Audio Đức thật `De-hallo.ogg` (1,42 giây): STT nhận `Hallo!`; gateway STT 1.150 ms, HTTP 1.166 ms. Đã dùng chính transcript đó gửi sang LLM thành công.
- Audio byte không hợp lệ gửi tới STT thật qua Node: HTTP 400 như mong đợi.

Audio công khai của [Jeuwre trên Wikimedia Commons](https://commons.wikimedia.org/wiki/File:De-hallo.ogg), giấy phép [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), tải bản gốc không sửa vào `.runtime/`, không đưa vào Git. URL Special:FilePath ban đầu bị 403; URL upload gốc tải được. Mẫu native German một từ này không đại diện giọng Việt, câu dài, nhiễu hay chất lượng nhận diện toàn diện.

## 11. Kết quả benchmark thực tế

Model đã warm, text ngắn A1, AI chạy tuần tự, queue tối đa 10, timeout 60 giây, context 2048, output max 256, rate 30 POST/phút. Bốn batch độc lập, tổng 18 request. p50/p95 theo nearest rank, bao gồm HTTP và queue. Số mẫu nhỏ, p95 ở batch nhỏ gần như max.

| Đồng thời | Thành công | Rate/busy reject | p50 (ms) | p95 (ms) | Throughput (request/s) |
| --- | --- | --- | --- | --- | --- |
| 1 | 1/1 (100%) | 0 | 504 | 504 | 1,98 |
| 2 | 2/2 (100%) | 0 | 457 | 918 | 2,18 |
| 5 | 5/5 (100%) | 0 | 1.412 | 2.322 | 2,15 |
| 10 | 10/10 (100%) | 0 | 2.122 | 4.395 | 2,27 |

Ở batch 10, queue cao nhất 3.912 ms; output token/s 116–125 theo eval_count/eval_duration của Ollama. Đây là tốc độ sinh output, không phải throughput token tổng gồm prompt/cold load. Raw local: `benchmark-results.json`. GPU trace local: `.runtime/gpu-inference.csv`; `ollama ps` xác nhận chạy 100% GPU.

Đây là benchmark giới hạn của ứng dụng (một tác vụ đang chạy, queue/rate cố định), không phải benchmark sức chịu tải tối đa GPU. Chưa đo GPU saturation/VRAM peak độc quyền, chưa test 100–200 người, chưa load test audio nhiều người, chưa stress lâu dài. Không có số đo TTFA vật lý/TTS thực tế; UI chỉ có event bắt đầu SpeechSynthesis khi có trình duyệt hoạt động.

## 12. Các vấn đề chưa kiểm chứng

- Mic thật: cấp/từ chối permission, mic USB chọn đúng qua âm thanh, thiết bị đang bận, rút mic, thay device và echo từ loa cần thử trên máy.
- SpeechSynthesis: danh sách voice Đức thực tế, âm thanh phát ra, chất lượng, autoplay/replay/stop, thiếu voice, TTFA vật lý chưa kiểm chứng. Mock chỉ chứng minh logic không chọn voice Anh.
- Chrome, Edge, Android, iOS và Safari: chưa test thực tế; MIME negotiation và fallback có trong code. Browser automation thất bại do lỗi phiên công cụ, không có screenshot/DOM để chứng nhận UI rendering.
- Giọng Đức của người Việt: chưa có dữ liệu audio học viên và ground truth; không đưa ra kết luận chất lượng.
- Ngrok: binary có, nhưng không khởi động tunnel hoặc dùng authtoken. `tunnel.ps1` phải chặn mật khẩu demo trước public.
- Prompt injection nâng cao, câu phức, lỗi ngữ pháp do chính AI tạo và tính chính xác nhận xét chưa thể bảo đảm. Trong các lần thử trước sửa từng có `Wie war die Besuch?`, feedback sai ngôn ngữ và lẫn corrected/reply.
- Chưa đo cold start sau ép unload với warm-up mới; phép đo đã warm không thể thay thế cold benchmark.
- Chưa so Whisper Base/Small bằng corpus chung; chưa cần tải thêm Base từ phép đo ngắn hiện có.

## 13. Khởi động và dừng

```powershell
.\scripts\setup.ps1
.\scripts\start.ps1
.\scripts\health.ps1
.\scripts\stop.ps1
```

Setup cần Internet cho dependency/model chưa có; chạy lại dùng cache. Start không yêu cầu Administrator thông thường, không sửa Firewall. Nếu PowerShell chặn script, dùng lệnh ExecutionPolicy Bypass chỉ cho process theo README. Start có thể `-OpenBrowser`. Đọc `.runtime/*.err.log` khi readiness timeout; không có audio/transcript học viên trong log do ứng dụng chủ động ghi.

Stop kiểm tra root, PID, creation timestamp, executable rồi dừng process tree đó để xử lý Python venv launcher/child. Không tìm và kill tất cả Node/Python/Ollama. Ollama đã được ứng dụng cài sẵn khởi động trước scripts nên không thuộc PID registry project và được giữ lại.

Đã kiểm thử vận hành thật sau sửa: stop giải phóng cả port 3000 và 8001; Ollama có sẵn vẫn chạy. Start khởi động lại thành công; gọi start lần thứ hai nhận hệ thống đã sẵn sàng. Chạy lại setup thành công và kiểm tra hash xác nhận `.env` không bị thay đổi. Warm-up lần cuối đo 335 ms trên model đã nạp.

## 14. Public bằng ngrok

Đã kiểm thử guard: `tunnel.ps1` từ chối password demo trước khi gọi ngrok. Không mở tunnel. Đổi password local thử nghiệm thành password ngẫu nhiên ít nhất 24 ký tự, có chữ hoa/thường/số; restart web. Cài/config ngrok theo README, nhập token riêng trong terminal từ dashboard, không đưa token vào repository/chat. Chỉ khi chủ động muốn public mới chạy `scripts/tunnel.ps1`.

Script kiểm tra web health, xác thực với password hiện tại, độ mạnh sơ bộ của password và ngrok config/authtoken trước `ngrok http http://127.0.0.1:3000`. Kiểm tra độ dài/thành phần không chứng minh entropy; người dùng cần sinh password ngẫu nhiên. Chỉ chia sẻ HTTPS URL và mật khẩu qua kênh riêng; Ctrl+C đóng tunnel. Không public 8001 hoặc 11434.

## 15. Giới hạn prototype

Basic Auth dùng chung cho demo; rate limit dùng chung; history nằm trong tab và client gửi lại. Context được giới hạn bằng num_ctx + số lượt/ký tự, chưa có bộ đếm tokenizer chính xác. Output JSON có thể bị cắt khi hết token và bị trả lỗi 502 để người dùng gửi lại. Không streaming/realtime, không database, không user/session isolation đầy đủ và không chấm phát âm. Native inference STT có thể hoàn tất sau khi HTTP client đã hủy. TTS phụ thuộc OS/browser và voice online có thể xử lý văn bản bên ngoài.

## 16. Đề xuất phát triển tiếp theo

1. Thử mic/TTS desktop thật, sau đó Android/iOS; ghi latency theo từng thiết bị và trình duyệt, đặc biệt autoplay/iOS MediaRecorder.
2. Thu bộ audio Đức giọng Việt có consent, transcript chuẩn và câu A1/A2/B1; đo WER/latency Small so Base trước khi đổi model.
3. Thêm bộ đánh giá semantic riêng cho sửa ngữ pháp, tiếng Việt, độ tự nhiên, không lặp và prompt injection; giáo viên kiểm tra các câu mẫu.
4. Đo cold start, full 25 giây audio và tải hỗn hợp STT/LLM lâu hơn trong giới hạn máy; chỉ tăng concurrency khi có số liệu.
5. Cân nhắc Piper local nếu voice Đức trình duyệt không ổn; chưa tải thêm model TTS trong phiên này.
6. Nếu mở rộng ra ngoài demo nhóm nhỏ: xem lại authentication/session, quota từng người, logs/quyền riêng tư, giới hạn dịch vụ và reproducible dependency lock.

## 17. Bổ sung tiếng Anh và đổi cổng

Theo yêu cầu tiếp theo, đổi cổng mặc định và `.env` local từ 3000 sang **31789**. Đồng bộ Node, .env.example, scripts và README; giữ timeout health ở 3.000 ms.

UI có hai lựa chọn: **Tiếng Đức · Deutsch** / **Tiếng Anh · English**. Lựa chọn được truyền đến cả STT và chat; backend chỉ cho phép de/en, mặc định de để tương thích các client cũ. Whisper Small hiện dùng language=de hoặc en theo từng request, không tải thêm model. Qwen dùng prompt riêng cho từng ngôn ngữ, nhận xét bằng tiếng Việt. SpeechSynthesis lọc đúng voice de/en; đổi ngôn ngữ dừng giọng, reset lịch sử và cập nhật câu chào/placeholder. Không đổi ngôn ngữ khi đang thu âm hoặc xử lý lượt nói.

Kiểm tra bổ sung:

- npm run check: PASS; npm test: **15/15 PASS**; Python compile PASS.
- Mock test kiểm tra chọn voice theo ngôn ngữ, truyền language đến STT/chat, reset history và từ chối language không hỗ trợ.
- Integration thật tại cổng 31789: **10 ca chat Đức/Anh**, audio Đức, audio Anh, cả hai chuỗi STT → LLM và audio lỗi đều đạt assertions.
- Tiếng Anh A1: `I learns English.` → `I learn English.`, feedback giải thích bằng tiếng Việt. A2/B1 giữ câu đúng và đặt câu hỏi tiếp nối tiếng Anh.
- Chat tiếng Anh đã warm: HTTP **487–544 ms** trong 3 ca thử; nhận diện audio Anh **1.185 ms** phía gateway (**1.190 ms** HTTP).
- Audio Anh do giọng SAPI tiếng Anh cài sẵn trên Windows tạo local, nội dung `Hello, my name is Bao. I am learning English.`; Whisper nhận đúng câu mẫu. Đây là audio tổng hợp, không chứng nhận microphone hay SpeechSynthesis trong browser.

## 18. Sửa microphone và Auto Conversation (source local mới nhất)

### Kết luận root cause

Người dùng xác nhận lỗi xảy ra trên **một máy khác**, truy cập ngrok bằng **Chrome và Firefox** đã được cấp quyền. Chưa nhận được audio hoặc số đo từ microphone của máy đó. **Chưa xác định root cause vật lý**; không kết luận mic quá nhỏ, model lỗi hoặc VAD là nguyên nhân trên máy người dùng, và chưa có căn cứ yêu cầu nói to hơn.

Finding xác nhận được trong source trước sửa: nhánh transcript rỗng tại `server.mjs` (bản HEAD trước sửa dòng 83) luôn trả cùng lỗi HTTP 422, làm mất toàn bộ thông tin phân biệt mic im lặng, VAD loại audio hay Whisper không tạo chữ. `stt.py` trước sửa không trả RMS/peak/duration_after_vad; `public/app.js` không đo tín hiệu, không có preview nên không có bằng chứng phía client để chẩn đoán. Ngôn ngữ de/en trong source hiện có đã được truyền đúng; không phát hiện hardcode de cho lựa chọn en.

Sau sửa, API giữ diagnostics và mã `SILENT_AUDIO` / `NO_SPEECH_AFTER_VAD` / `EMPTY_TRANSCRIPT`. Decode lỗi/dài quá giới hạn trả 400, lỗi inference STT trả 503. Audio toàn samples 0 được phát hiện trước inference; VAD mặc định vẫn bật.

Bằng chứng kiểm soát trên **mẫu tổng hợp đã biết có lời nói**: giảm amplitude 46 dB tạo audio RMS 0,00044034 (−67,12 dBFS), peak 0,00482178. VAD giữ 3.999/4.559 ms và nhận `My name is Bow. I am learning English`, mất phần Hello. Thử lại **đúng bytes đó**, explicit debug không VAD, giữ đủ 4.559 ms và nhận `Hello, my name is Bao. I am learning English.`. Đây là ca chứng minh cần phân biệt VAD với input; **không chứng minh nguyên nhân lỗi của mic máy khác** và không có thay đổi tắt VAD toàn hệ thống.

### File / vị trí thay đổi

| File | Vị trí / nội dung |
| --- | --- |
| public/app.js | `:157` meter, `:187` openMic, `:277` startManual, `:224` acceptPcm, `:352` transcribeClip, `:391` playAI, `:116` cancel: state machine, đo tín hiệu, preview, VAD, hủy/cleanup và TTS recovery |
| public/audio-core.js | Signal math RMS/peak/dBFS; SpeechGate; bounded PreRoll 400ms; WAV PCM16 |
| public/pcm-worklet.js | Gom PCM thật từ audio rendering thread; 0 output, không phát input ra loa |
| public/index.html / style.css | Manual/Auto, waveform/meter/timer, preview, threshold/calibration, debug và nút tắt mic mọi trạng thái |
| server.mjs | `:94` phân biệt transcript rỗng; serve audio assets; validate de/en, debug VAD; giữ diagnostics qua 422; queue/auth/limits hiện có được giữ |
| stt.py | `:40` decode_bounded(..., with_info=True), `:124` silent detection, `:129` durationAfterVadMs; metadata codec/rate/channel, RMS/peak/dBFS, VAD duration và task transcribe |
| test/audio-core.test.mjs | Math, silence/noise/minimum duration/hesitation/max turn/pre-roll/WAV/worklet |
| test/frontend.test.mjs | State machine và resource lifecycle, mic exact, preview, languages, TTS/cancel/timeout/error paths |
| test/server.test.mjs / test/stt_test.py | Preserve diagnostics, VAD override guard và decoded stats |
| test/audio_pipeline.py | API integration Đức/Anh, nhiều codec, silence/noise, duration, controlled VAD comparison |
| package.json / README.md / AUDIT_REPORT.md | Check audio scripts; hướng dẫn đo và báo cáo |

Các thay đổi chưa commit từ trước về password opt-in, ngrok/stop scripts và .env.example được giữ nguyên. Không ghi đè `.env`, không đổi password/cổng/model, không tải thêm model hoặc frontend framework. Không commit/push trong phiên này. Khi restart project, tunnel đang có đã dừng và **không được mở lại**, web chỉ chạy localhost:31789.

### Pipeline và trạng thái vận hành

`IDLE → LISTENING → RECORDING → TRANSCRIBING → THINKING → SPEAKING → LISTENING`, có ERROR/CANCELLED. Mỗi capture/request có epoch; callback trễ không được gửi lại hoặc bật mic sau khi đã dừng. Double click và upload trùng được chặn.

Manual vẫn dùng MediaRecorder và đợi dataavailable/onstop để tạo **file hoàn chỉnh**. Mặc định dừng ở bước preview; người dùng nghe lại rồi chủ động gửi STT. Có thể bỏ preview-first để giữ hành vi tự nhận diện ngay sau stop. File MIME/type/byte/duration hiển thị sau khi kết thúc. `getUserMedia` dùng deviceId exact khi chọn mic; panel trả cả requested ID và track settings thực.

Auto dùng AudioWorklet PCM, RMS threshold mặc định −42 dBFS (chỉnh −65..−15), tối thiểu 400ms trên ngưỡng, pre-roll ring 400ms, silence mặc định 1.800ms (chỉnh 1.000..4.000), max nói 25s. Nghe im lặng chưa phát sinh turn; burst ngắn bị discard. Hiệu chuẩn nền lấy mức 95th percentile trong 1,5s rồi cộng 10dB và clamp vào khoảng hỗ trợ. Khi hoàn tất lượt, mic/tracks bị tắt trước STT/LLM/TTS. AudioContext Auto đã unlock được suspend để dùng lại sau TTS; được close khi dừng/lỗi/ẩn trang. Mỗi lượt tạo một WAV mono 16k; nếu device/context có sample rate khác, OfflineAudioContext resample trước encode. Không ép context 16k khi mở mic để tránh vấn đề khác sample rate ở Firefox.

Visualizer dùng AnalyserNode/getFloatTimeDomainData/requestAnimationFrame; waveform là data thật, phóng đại hiển thị ×8, số đo debug không phóng đại. Track listeners, worklet port/node, nguồn audio, animation frame, timer, fetch và blob URL được cleanup. Không nối input microphone ra loa. Nút cancel luôn có thể tắt mic/request/TTS. Tab bị ẩn cũng dừng capture.

TTS chỉ đọc reply theo voice de/en, giữ strong reference utterance, có watchdog cho autoplay/start/end. Kết thúc TTS chờ 350ms rồi mới nghe tiếp nếu Auto vẫn bật. Lỗi/voice thiếu/autoplay bị chặn dừng Auto và hiển thị cách thử lại, không lặp bật mic ngoài ý muốn. TTS latency UI là thời gian đến event onstart, **không phải TTFA âm thanh đo bằng thiết bị**.

Preview dùng URL.createObjectURL và revoke khi thay bản thu/reset/pagehide. Audio chỉ ở RAM/tab và RAM service; debug chỉ có technical metadata, không log raw audio/transcript/password. Request debug không VAD chỉ bật sau khi người dùng đã phát preview và tích xác nhận bản thu có lời nói; Node và STT cùng yêu cầu `debug=1&vad=off`. Ngôn ngữ de/en đi xuyên suốt, Whisper task transcribe, không dịch transcript.

### Automated tests phiên này

- `npm run check`: PASS, gồm cả audio-core.js và pcm-worklet.js.
- `npm test`: **31/31 PASS**, bao gồm HTTP loopback thật với upstream mock, DOM/MediaRecorder/AudioContext/Worklet/TTS mock và signal math thật.
- `.venv/Scripts/python.exe -m py_compile stt.py test/audio_pipeline.py`: PASS.
- `.venv/Scripts/python.exe test/stt_test.py`: **4/4 PASS**, decoder PyAV thật, metadata và giới hạn 30 giây.
- `test/audio_pipeline.py`: **PASS trên Node + Whisper + Ollama thật**. Codec test chuyển mã bằng PyAV trong RAM; không dùng microphone.

Các ca Node cover: chọn đúng device, track cleanup, preview trước STT, transcript gốc/chỉnh sửa, chuyển Đức/Anh, silence/short noise, minimum speech, ngập ngừng, max 25s, pre-roll, queue/cancel/timeout, callback cũ, disconnect, no-signal, TTS missing/error/autoplay block và không thu trong lúc SPEAKING. API outage Ollama/Whisper được kiểm soát bằng mock; không tắt các dịch vụ khác để tạo lỗi.

### Thông số audio và integration thực tế

Các số dưới đây từ audio **public hoặc tổng hợp**, không phải microphone máy người dùng. Nguồn Đức/Anh ghi ở scripts/FIXTURE.md; dữ liệu test trong `.runtime/audio-pipeline-results.json` (ignored).

| Mẫu | Bytes | Rate / channel nguồn | Duration decode | RMS / peak | dBFS | VAD giữ | STT gateway / HTTP |
| --- | --- | --- | --- | --- | --- | --- | --- |
| English WAV, pcm_s16le | 201.102 | 22.050Hz / 1 | 4.559ms | 0,08924968 / 0,96508789 | −20,99 | 4.559ms | 1.224 / 1.229ms |
| German Ogg, vorbis | 13.881 | 44.100Hz / 1 | 1.420ms | 0,09987373 / 0,74182129 | −20,01 | 1.276ms | 1.132 / 1.134ms |
| English WebM, opus | 36.454 | 48.000Hz / 1 | 4.559ms | 0,08757460 / 0,94366455 | −21,15 | 4.559ms | 1.160 / 1.161ms |
| English MP4, aac | 35.059 | 48.000Hz / 1 | 4.565ms | 0,08852292 / 0,96191406 | −21,06 | 4.565ms | 1.186 / 1.187ms |

Tất cả decode về mono 16.000Hz. English bình thường nhận đúng câu mẫu, German nhận `Hallo!`. Cùng transcript đó gửi Qwen thành công: LLM gateway/HTTP English **540/541ms**, German **389/390ms**. Tổng thời gian HTTP STT+LLM đo ở client test: English **1.770ms**, German **1.524ms**, chưa gồm TTS và thời gian người dùng thu/xem preview.

Digital silence 1s: RMS=0, peak=0, HTTP422 `SILENT_AUDIO`, không inference. Noise nền có seed, RMS=0,0009917 (−60,07dBFS): VAD giữ 0ms, HTTP422, không gửi LLM. WAV dài 31s: HTTP400. Debug VAD off thiếu explicit debug: HTTP400. Mẫu attenuated và VAD-on/off so sánh ở phần root cause.

Không có số đo TTS thật, tổng end-to-end tới loa hay microphone trên máy khác. Không ghi số liệu giả cho các mục đó.

### Tình trạng Manual / Auto / Live và phần còn lại

| Chế độ | Kết quả đã chứng minh | Chưa chứng minh |
| --- | --- | --- |
| Manual | Preview/cleanup/state qua mock; codec/file → STT → LLM qua audio thực | Thu mic / nghe loa thật trong Chrome/Firefox trên máy người dùng |
| Auto Conversation | VAD/pre-roll/hesitation/timing/state/cancellation/TTS recovery qua mock | Chạy vòng hội thoại với AudioWorklet + mic + SpeechSynthesis trong browser thật |
| Live Transcription | **Chưa triển khai / chưa bật**; không dùng cloud STT | Chưa đo streaming latency/accuracy |

Đánh giá live transcript: Web Speech interim có thể đi ra dịch vụ browser/cloud, không được chọn. Chunk Whisper làm tăng tải, đòi decoder/context và backpressure; không thể coi mỗi MediaRecorder chunk là file độc lập. Phiên này ưu tiên final transcript chính xác mỗi lượt, không thêm flag rỗng hoặc thay framework. AudioWorklet hiện chỉ phục vụ capture/VAD cho một WAV hoàn chỉnh, không streaming partial vào Qwen.

Giới hạn còn lại: RMS không phân biệt ngôn ngữ/người nói với tiếng ồn lớn liên tục; cần hiệu chuẩn thực tế, có thể có false turn nếu noise cao hơn threshold trên 400ms. Server Whisper VAD vẫn là lớp lọc tiếp theo nhưng cũng không bảo đảm mọi audio noise đều bị loại. Chưa có bản thu/gain/noise floor của mic máy khác nên root cause người dùng còn mở. Chưa chứng nhận Android/iOS, AudioWorklet / OfflineAudioContext / autoplay cụ thể của từng browser, physical feedback/echo hoặc nút mute phần cứng. Không đánh dấu physical microphone test thành công.

Cách kiểm tra tiếp: ở UI mới, chọn đúng ngôn ngữ và mic, bật debug, dùng Manual ghi một câu bình thường, nhìn meter và nghe preview. Nếu preview im lặng, kiểm tra input device/mute/OS gain. Nếu nghe rõ mà STT rỗng, xem mã lỗi, RMS, durationAfterVadMs và dùng explicit retry-no-VAD khi đã xác nhận có lời nói. Chỉ cân nhắc tăng mức input sau khi có số đo / bản thu xác nhận quá nhỏ.

## Trạng thái Git phiên microphone

Giữ các thay đổi chưa commit trước đó. Phiên này không chạy git add, commit hoặc push. `.env` vẫn ignored, không đổi password/cấu hình hợp lệ. Xem git status cuối để review cả thay đổi cũ lẫn mới trước khi commit.

Health cuối: web/Ollama/model/STT đều OK. GET /, /audio-core.js, /pcm-worklet.js, /app.js đều HTTP200 với auth. Các port 31789/8001/11434 chỉ bind 127.0.0.1; không có ngrok inspector 4040 listening.

```text
 M .env.example
 M AUDIT_REPORT.md
 M README.md
 M package.json
 M public/app.js
 M public/index.html
 M public/style.css
 M scripts/stop.ps1
 M scripts/tunnel.ps1
 M server.mjs
 M stt.py
 M test/frontend.test.mjs
 M test/server.test.mjs
 M test/stt_test.py
?? public/audio-core.js
?? public/pcm-worklet.js
?? test/audio-core.test.mjs
?? test/audio_pipeline.py
```

## 19. Cô lập microphone và tối giản Voice Chat

> Lịch sử phiên trước. Luồng Auto ở mục này đã được thay bằng thu âm hai lần nhấn tại mục 20.

### Bằng chứng người dùng và kết luận

Bản thu theo người dùng: **5,18 giây, 81,4 KiB, audio/webm;codecs=opus**, player phát hết nhưng **không nghe giọng người dùng**. Không nhận được bytes của bản thu, RMS/peak hoặc trạng thái player từ máy có lỗi. Do đó **chưa xác nhận root cause vật lý**. Dung lượng/thời lượng/MIME chỉ chứng minh có container audio, không chứng minh có tiếng nói. Phiên này ưu tiên capture/playback, không đổi Whisper/Qwen/model hoặc chạy thêm AI để suy diễn nguyên nhân.

Finding code xác nhận: `HEAD public/app.js:458` phát preview qua `.play()` mà không đặt lại `muted`/`volume`; việc người dùng từng mute/giảm volume player có thể tồn tại qua các bản thu. Đã reset player `muted=false`, `defaultMuted=false`, `volume=1` khi tạo preview và trước khi phát. Đây là sửa một khả năng cụ thể, **chưa phải bằng chứng lỗi người dùng do player mute**. Không tìm thấy nhánh normal-stop giải phóng track trước khi nhận final dataavailable; test mới xác minh track vẫn live tại onstop rồi mới release. MediaRecorder lấy chính stream từ getUserMedia, không lấy output của AudioContext; suspended meter không được xem như bằng chứng raw recorder im lặng.

### Trang mic độc lập

`/mic-test` chỉ nạp `audio-core.js` (math) và `mic-check.js`, không nạp app AI. Không fetch/upload/gọi health/STT/LLM/TTS/VAD. Flow: cấp quyền → chọn deviceId cụ thể → thu 5 giây → nghe lại. Actual track label/settings/ID, enabled/muted/readyState, recorder state và `recorder.stream === stream` hiển thị trong thông số.

- Capture mặc định yêu cầu echoCancellation/noiseSuppression/autoGainControl=false riêng cho test; checkbox bật cho phép A/B có chủ ý. Không tự tắt xử lý hoặc VAD toàn hệ thống. Main Settings có tùy chọn xử lý mic, mặc định giữ true như trước.
- MediaRecorder khởi động trực tiếp từ stream trước khi khởi tạo meter. AudioContext resume/meter lỗi không chặn hoặc dừng capture; decode PCM không chặn nghe preview. Đồng hồ/timer 5s độc lập với analyser.
- Waveform/meter dùng dữ liệu thật; microphone không nối ra loa. Sau final Blob, OfflineAudioContext decode toàn file, tính RMS/peak/dBFS từng channel, sample count/rate/duration. Đây là thông số của PCM đã decode/resample; sample rate thiết bị gốc vẫn ở getSettings.
- PCM tất cả 0 được ghi rõ là im lặng; PCM rất nhỏ có cảnh báo số đo. PCM có tín hiệu không được gọi là đã thu giọng người dùng (có thể chỉ là noise/DC offset). Lỗi decode không bị coi như thành công; preview vẫn có thể phát.
- Preview ở RAM, URL được revoke khi thay/rời trang. Cancel/permission pending/stale callback có generation guard; tracks/recorder/context/timers/frame/listeners được dọn. Nút nghe reset mute/volume; tab/loa/OS mute không tự thay đổi.

Codex không nghe được microphone trên máy khác. **Không đánh dấu physical microphone test hoặc audible preview test thành công.** User cần thực hiện 3 thao tác tại màn hình này và xác nhận nghe được giọng trước khi tiếp tục chẩn đoán AI.

### UI và hội thoại

Màn hình chính còn tiêu đề, trạng thái Local AI, ngôn ngữ Đức/Anh, chat bubbles, waveform, một mic lớn, Dừng, Nhập text và Settings nhỏ. Textarea chỉ mở khi nhấn Nhập text. Mic/permission/test/voice/level chuyển vào Settings; Manual, audio preview, ngưỡng/silence và metrics/debug ở mục details thu gọn.

Mic chính mặc định Auto và **nghe ngay** khi nhấn, không đọc greeting trước khi mở mic. Sau mỗi lượt vẫn tự STT → Qwen → hiển thị + TTS → nghe tiếp. Giữ pre-roll/silence/min speech/max turn/cleanup/cancellation từ phiên trước. Không thêm streaming hoặc framework. Chat không lặp hai bubble cho transcript giống hệt; correction/feedback đặt ngắn dưới câu AI chỉ khi corrected khác nội dung gửi. Phần AI backend và logic đa ngôn ngữ không thay đổi.

### File thay đổi trong phiên

- `public/mic-test.html`, `public/mic-check.js`: bài test capture/playback độc lập.
- `public/index.html`, `public/style.css`: màn hình Voice Chat, Settings thu gọn, responsive, nút mic lớn.
- `public/app.js`: nút mic chính, nghe ngay, toggle Settings/text, preview unmute, gợi ý khi không có tín hiệu, chat/correction gọn; không đổi model/STT.
- `server.mjs`: chỉ bổ sung static routes có auth cho /mic-test và /mic-check.js.
- `package.json`, `test/frontend.test.mjs`, `test/mic-test.test.mjs`: syntax check và regression cập nhật.
- `README.md`, `AUDIT_REPORT.md`: hướng dẫn 3 bước và bằng chứng/giới hạn.

### Kiểm tra thực tế và tự động

- `npm run check`: PASS.
- `npm test`: **39/39 PASS**. Trong đó test mic độc lập mô phỏng MediaRecorder/AudioContext/decoder để chứng minh: đúng stream/device, 5s không upload, Blob nonempty nhưng PCM 0 vẫn bị xem im lặng, suspended meter vẫn ghi được, A/B processing, player unmute và stale cleanup. Những test này không thay thế audio vật lý.
- `.venv/Scripts/python.exe -m py_compile stt.py`: PASS; Python/STT không sửa trong phiên này.
- Không chạy thêm inference/Whisper integration để “chứng minh mic”; chưa đạt điều kiện audio người dùng nghe được. Các integration mẫu ở mục 18 là lịch sử riêng.
- Restart **chỉ web process của project** sau đối chiếu PID/creation time/executable. Giữ STT, Ollama và **tunnel đang có**; không tạo tunnel mới. `.env` được hash-check trước/sau, không thay đổi password/cấu hình.
- Localhost: `/`, `/mic-test`, `/mic-check.js` đều HTTP200 với auth.
- Ngrok HTTPS hiện có: `/`, `/mic-test`, `/mic-check.js` đều HTTP200 với auth. Đây là kiểm tra delivery/HTTPS/auth, **không phải kiểm thử permission/mic/âm thanh trên browser máy khác**.
- Không thay authentication, upload limits, timeouts, model, driver hay firewall. Không public trực tiếp Whisper/Ollama. Không commit/push trong phiên này.

Cách thử tối đa 3 bước: mở `/mic-test` → Cấp quyền → chọn mic và Thu 5 giây → Nghe lại. Nếu PCM 0, xử lý nguồn thu/mute/input device trước. Nếu PCM có tín hiệu nhưng loa im lặng, kiểm tra player/tab/output/OS. So sánh tắt/bật processing khi cần. Sau khi đã nghe được giọng, trở lại `/`, chọn Đức/Anh và nhấn mic lớn để thử vòng hội thoại.

Trạng thái review cuối phiên tối giản (không stage/commit/push):

```text
 M AUDIT_REPORT.md
 M README.md
 M package.json
 M public/app.js
 M public/index.html
 M public/style.css
 M server.mjs
 M test/frontend.test.mjs
?? public/mic-check.js
?? public/mic-test.html
?? test/mic-test.test.mjs
```

## 20. Thu âm hai lần nhấn, audio riêng trong chat

Phiên ngày 08/12/2026 thay luồng Auto bằng MediaRecorder thủ công theo yêu cầu. Mục 19 và các mô tả Auto trước đó là lịch sử.

### Finding và thay đổi

Ở commit trước phiên này (`fb52581`), `public/app.js:78` (`clearClip`) và `:84` (`saveClip`) chỉ giữ một preview dùng chung, revoke URL khi thay bản thu. `:120` (`cancel`) dọn recorder/listeners; nút mic chính tại `:456` đi vào luồng dừng hội thoại. Đây là các nguyên nhân trong code khiến thao tác dừng không bảo đảm tạo một player riêng trong chat. Chưa có bytes audio từ máy người dùng để kết luận nguyên nhân microphone vật lý im lặng.

- `public/app.js:43` tạo bubble audio, Blob và URL riêng từng lượt. Transcript/lỗi/nút nhận diện lại thuộc chính bubble đó. Player reset muted/defaultMuted/volume khi tạo và khi nghe.
- `:94` gọi recorder.stop một lần, giữ callback đến final dataavailable/onstop. `:74` ghép toàn bộ chunks, tạo player trước cleanup tracks tại `:64` và trước request Whisper. Stop/abort/tab ẩn vẫn giữ bản thu đã hoàn tất.
- `:202` tự gửi nguyên Blob đến Whisper rồi transcript đến Qwen. Empty transcript, timeout hoặc lỗi Qwen giữ nguyên audio và thông báo lỗi dưới bản thu. Retry dùng lại đúng Blob. TTS chỉ đọc câu AI, có nút nghe lại và không mở mic cho lượt sau.
- `:282` chỉ revoke các URL khi xóa hội thoại; thu lượt mới, đổi ngôn ngữ và dừng không revoke bản thu trước. Rời trang thật sự giải phóng bộ nhớ; BFCache giữ các URL còn dùng.
- Mic đã chọn đi vào getUserMedia qua deviceId exact; MediaRecorder dùng chính stream đó. Track enabled/muted/readyState/settings, duration/bytes và meter RMS/peak/waveform có trong thông số. Meter không điều khiển thời điểm dừng và không chặn recorder khi AudioContext lỗi/suspended.
- Main UI bỏ Auto, Manual mode selector, silence threshold, calibration và các nút gửi STT thủ công. Chỉ còn ngôn ngữ, chat, mic, dừng, text dự phòng và Settings. Giữ trang mic độc lập.
- Node và faster-whisper mặc định `vad=off`; English truyền `language=en`, German truyền `language=de`. VAD on chỉ còn khả năng gọi trực tiếp cho chẩn đoán cũ; luồng chính không gọi. Không thêm model/framework/database/WebSocket/streaming.

### Kiểm chứng và giới hạn

- `npm run check`: PASS. `npm test`: **32/32 PASS**, gồm thứ tự final chunk → player → cleanup/upload, hai lần nhấn, nhiều URL độc lập, stop/timeout/empty STT/Qwen lỗi/retry, TTS không tự nghe tiếp và suspended meter.
- Python compile: PASS. `test/stt_test.py`: **4/4 PASS**, dùng decoder thật và model đã cache.
- `test/audio_pipeline.py`: **12 trường hợp PASS** với STT/Qwen đang chạy. WAV tiếng Anh, Ogg tiếng Đức, WebM/Opus và MP4/AAC có transcript với VAD off; hai mẫu đi tiếp Qwen trả lời. PCM im lặng trả `SILENT_AUDIO` với RMS/peak 0. File mẫu tiếng nói nhỏ vẫn được nhận diện khi VAD off. Kết quả lưu `.runtime/audio-pipeline-results.json` (ignored).
- Các file âm thanh kiểm thử là fixture/synthetic; chúng không chứng minh microphone của người dùng đã thu được giọng. **Chưa xác minh microphone vật lý, nghe lại giọng thật hoặc TTS nghe được trên Chrome/Firefox của máy người dùng.**
- Restart web/STT do project sở hữu sau đối chiếu PID, start time và executable. Giữ nguyên Ollama và tunnel ngrok hiện có. `.env` hash không đổi, password vẫn như yêu cầu; không đổi authentication.
- Local và URL HTTPS ngrok hiện có đều trả HTML/JS mới HTTP200 với auth; không có auth trả401. Health báo web/Ollama/model/STT sẵn sàng. Không tạo tunnel mới, không commit/push trong phiên này.

Cách thử: tải lại trang → chọn English/German → nhấn mic và nói → nhấn mic lần nữa → Play trong bubble của bạn. Transcript/câu AI tự xuất hiện sau đó; các bản thu cũ tiếp tục nghe được qua nhiều lượt.


## 21. Bỏ đăng nhập và làm rõ nút mic

Theo yêu cầu tiếp theo của chủ máy ngày 08/12/2026: đã commit bản thu âm hai lần nhấn trước khi sửa tiếp (`43706f1`). Đã loại bỏ Basic Auth, WWW-Authenticate và kiểm tra mật khẩu khỏi Node, cùng kiểm tra mật khẩu trong script tunnel. Các scripts kiểm thử/benchmark không gửi Authorization nữa. .env hiện có không bị sửa; các biến mật khẩu cũ không còn tác dụng. Không đổi tunnel hoặc model.

Màn hình chính bỏ nút Dừng bên cạnh mic. Khi đang thu, dòng chữ nhỏ ghi “Nhấn lại để dừng nói”; nhấn mic lần hai vẫn hoàn tất audio và tự gửi Whisper → Qwen → TTS. Hủy request/dừng TTS/thu không gửi nằm trong Settings, tên “Hủy xử lý hiện tại · giữ bản thu”, giữ nguyên audio. Nút hủy và nút kết thúc thu có hành vi khác nhau, nay không nằm cạnh nhau trên màn hình chính.

`npm run check`: PASS; `npm test`: 30/30 PASS. Hai test yêu cầu mật khẩu cũ đã bỏ; kiểm tra route không Authorization trả200, không có WWW-Authenticate và POST không custom header vẫn bị từ chối. Các test giữ audio/lifecycle/timeout/ngôn ngữ vẫn qua. Không tự push GitHub.


## 22. Tự retry Qwen khi kết quả sai cấu trúc

Backend thử tối đa hai lần sinh câu trả lời (một lần gốc, một retry) khi JSON không parse được, thiếu/sai kiểu reply/corrected/feedback hoặc reply rỗng. Retry giữ nguyên transcript/lịch sử/ngôn ngữ, yêu cầu JSON ngắn hơn và temperature 0. Cả hai lần dùng cùng queue slot, AbortSignal và deadline; lỗi mạng/upstream không tự lặp. Không chạy lại STT hoặc lưu phản hồi model gốc.

Frontend phân biệt Lỗi nhận diện và Lỗi AI trả lời. Sau khi Whisper đã có transcript, lỗi AI hoặc hủy bước AI giữ transcript/audio và nút Thử lại AI chỉ gọi /api/chat. Nhận diện lỗi vẫn có nút Nhận diện lại dùng Blob gốc. Lần AI thành công không ghi trùng lịch sử/bubble từ lần lỗi.

Kiểm tra: npm run check PASS, npm test 32/32 PASS. Các test gồm malformed/schema/JSON envelope rồi thành công, tối đa hai lần khi vẫn lỗi, cùng transcript/lịch sử, timeout ở retry và frontend không gọi STT lại khi AI lỗi. Restart riêng web có kiểm tra PID/start-time/executable; .env không đổi, giữ STT/Ollama/tunnel. Ngrok phục vụ JS mới HTTP200 và health ready. API Qwen thật trả lời “Hello Bao!” cho transcript “No, my name is Bao.” với lịch sử tên Ba. Nhánh model sai định dạng được kiểm tra bằng mock, không khẳng định đã tái hiện phản hồi lỗi gốc của người dùng. Không kiểm thử microphone vật lý trong phiên này. Không push GitHub.


## 23. Danh sách giọng Chrome trống

Ảnh người dùng hiển thị placeholder “Chưa có giọng phù hợp”. Điều này xác nhận không có voice khớp ngôn ngữ ở thời điểm dựng select, chưa chứng minh danh sách getVoices hoàn toàn rỗng hay thiếu riêng ngôn ngữ. Không có dữ liệu từ Chrome trên máy người dùng để kết luận nguyên nhân hệ điều hành/trình duyệt.

Đã thêm polling có giới hạn 2 giây lúc tải trang, khi nhấn Làm mới giọng đọc và trước khi phát nếu chưa có voice. Giữ voiceschanged, chuẩn hóa mã ngôn ngữ dấu gạch dưới/gạch ngang, hiện số giọng phù hợp hoặc phân biệt danh sách rỗng/thiếu ngôn ngữ/không hỗ trợ. Settings Debug có metadata danh sách voice; lỗi TTS giữ mã event.error. Không tự dùng giọng khác ngôn ngữ và không cài thêm model/giọng. Token hủy chặn phát câu AI cũ sau khi người dùng bắt đầu thu trong lúc đang chờ voice.

npm run check PASS; npm test 34/34 PASS. Test mô phỏng voice tải trễ, danh sách hoàn toàn rỗng, chỉ có ngôn ngữ khác, làm mới, mã not-allowed và hủy trong lúc chờ voice. Chưa xác minh có giọng Chrome hoặc nghe được TTS trên máy người dùng; thay đổi không thể tự cung cấp voice nếu môi trường không có. Không đổi .env, backend/model/tunnel; không push GitHub.


## 24. Trả lời trước, câu hỏi tiếp nối là tùy chọn

Finding: schema mô tả reply luôn có một follow-up question, prompt Anh yêu cầu hỏi một câu tiếp nối và prompt Đức yêu cầu trả lời rồi hỏi MỘT câu. Yêu cầu này khuyến khích model luôn hỏi, chưa nhấn mạnh việc trả lời câu hỏi của học viên trước. Không có phản hồi gốc để kết luận mọi lần lặp câu đều do cùng nguyên nhân.

Đã đổi cả JSON schema và prompt Anh/Đức: trả lời trực tiếp trước, chỉ hỏi thêm tối đa một câu khi tự nhiên; không chỉ lặp câu học viên hoặc hỏi lại thông tin có trong history. Trợ lý tên Deutsch Talk; tên học viên lấy từ history. Thêm ví dụ câu hỏi tên và xác nhận sửa tên; cân bằng các ví dụ bằng câu trả lời không chứa câu hỏi. Giữ corrected/feedback riêng và không đổi audio/STT/TTS/model.

npm run check PASS; npm test 34/34 PASS (bao gồm bản sửa voice trước đó). Kiểm tra Qwen thật 5 lượt: What is your name. và What is your name? đều trả tên Deutsch Talk; No, my name is Bao. xác nhận Bao; Wie heißt du? trả tên bằng tiếng Đức; I learn English. nhận lời đáp không phải câu hỏi. Kết quả lưu .runtime/dialogue-results.json (ignored). Đây là các mẫu kiểm chứng, không bảo đảm model không bao giờ lặp câu hỏi ở ngữ cảnh khác.

Restart riêng web có đối chiếu ownership; hash .env không đổi, ngrok cũ health ready. Không đổi model/auth/tunnel, không push GitHub.
