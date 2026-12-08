# AUDIT REPORT — Deutsch Talk

Ngày kiểm tra: 08/12/2026, múi giờ Asia/Bangkok. Repository local: `D:\Code\deutsch-talk`, branch `dev`. Đã đọc toàn bộ source ban đầu, README.md, CODEX_AUDIT.md và yêu cầu đính kèm trước khi sửa. Không push, merge hoặc commit.

> Cập nhật theo yêu cầu tiếp theo: bản hiện tại dùng http://localhost:31789 và hỗ trợ hội thoại Đức/Anh. Số đo và các tham chiếu cổng 3000 bên dưới thuộc phiên audit ban đầu.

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

## Trạng thái Git

Theo yêu cầu người dùng, commit toàn bộ thay đổi source, scripts, tests và tài liệu của phiên audit cùng bổ sung Đức/Anh vào branch dev. Không push lên GitHub. `.env`, venv, model, audio fixture, log/PID và kết quả raw vẫn bị Git ignore và không thuộc commit. Các trạng thái staged/unstaged cũ đã được thay bằng nội dung cuối để commit.
