# Lingua Talk V2.3.1

[Hướng dẫn V2.3.1](GUIDE-V2.3.md) · Thư viện giọng đọc English và Luyện phát âm local. Xem [engine, license và benchmark](docs/pronunciation-research.md). Lab mặc định tắt. Cài riêng bằng `npm run pronunciation:setup`, đặt `PRONUNCIATION_ENABLED=true` trong .env rồi chạy `npm run dev`. Mặc định chỉ dùng qua localhost. Xem GUIDE-V2.3.md để cấu hình ngrok, mã truy cập và điều kiện giấy phép.

[Benchmark V2.3.1](docs/benchmark-v231.md) · Đối chiếu nội dung bằng Whisper local khi chấm. Cảnh báo vàng có thể đi kèm điểm phát âm. Điểm này không đo số từ đọc đúng. Phần hội thoại công khai và quyền chấm qua ngrok được cấu hình riêng.

[Hướng dẫn V2.2](GUIDE-V2.2.md) · Tin nhắn thoại, nghe đối chiếu, Smart Voice và luyện rảnh tay.

Ứng dụng luyện hội thoại tiếng Đức hoặc tiếng Anh theo lượt: microphone → faster-whisper Small CPU INT8 → Qwen3 qua Ollama hoặc LM Studio → Kokoro CPU hoặc SpeechSynthesis theo ngôn ngữ đã chọn. Frontend HTML/CSS/JavaScript, backend Node.js, không database và không cần npm install.

Người dùng tự rèn luyện và nâng cao ngoại ngữ qua trò chuyện tự do hoặc các tình huống giao tiếp thực tế (A1–C2 với English, A1–B2 với Deutsch), xem gợi ý sửa ngữ pháp và diễn đạt tự nhiên bằng tiếng Việt, tra nhanh từ vựng/ý tưởng theo ngữ cảnh, luyện phỏng vấn du học nghề Đức và tải phiếu ôn tập phiên từ RAM.

## Chạy trên Windows

Trong VS Code, mở thư mục dự án rồi mở Terminal. Lần đầu chạy `npm run setup` để cài dependencies và tải model. Những lần sau chỉ cần:

```powershell
npm run dev
```

Lệnh này khởi động provider đã chọn, Whisper, Kokoro nếu có và web, rồi mở trình duyệt tại http://localhost:31789.  Các dịch vụ chạy nền; dùng `npm run stop` để dừng, `npm run health` để kiểm tra. `npm start` chỉ chạy web Node.js, dành cho trường hợp đã tự khởi động các dịch vụ AI.

Cần Node.js 22+, Git và PowerShell. `setup.ps1` có thể cài Python 3.11/Ollama bằng WinGet nếu thiếu; không thay đổi driver, firewall hay BIOS. Nguồn chính thức: [Python](https://www.python.org/downloads/release/python-3119/), [Ollama](https://ollama.com/download/windows), [ngrok](https://ngrok.com/download/windows).

```powershell
git clone -b feature/conversation-experience-v22 https://github.com/hoangbao179/deutsch-talk.git
cd deutsch-talk
.\scripts\setup.ps1
.\scripts\start.ps1
```

Với ECO, lần đầu tải Qwen3 4B (~2,5 GB) và faster-whisper Small. Cần ít nhất 8 GB ổ trống, Internet cho cài đặt/tải model. Setup có thể chạy lại; model và venv đã có được tái sử dụng. Nếu Windows chặn script, chạy bằng PowerShell với `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1` (chỉ áp dụng cho process đó), tương tự với start.

Mở [http://localhost:31789](http://localhost:31789), không cần đăng nhập. Giữ `.env` ở local, không đưa lên Git. Cấu hình có sẵn được giữ nguyên. Start nạp model/warm-up trước khi báo sẵn sàng; không mở ngrok.

```powershell
.\scripts\health.ps1
.\scripts\stop.ps1
.\scripts\start.ps1 -OpenBrowser
```

Log và PID nằm trong `.runtime/` (Git ignore). Stop chỉ dừng PID do script tạo, kiểm tra đường dẫn executable và thời điểm tạo; Ollama đã chạy từ trước vẫn tiếp tục chạy. Khi startup lỗi, đọc `.runtime/*.err.log`, chạy stop rồi start lại. Mặc định các port 31789/8001/11434 chỉ bind loopback; script không chiếm port đã thuộc service khác.

## Kiểm tra mic trước (3 bước)

Mở [Test microphone local](http://localhost:31789/mic-test), hoặc thêm `/mic-test` vào **link ngrok hiện có**. Có thể mở từ Cài đặt → Test microphone.

1. Nhấn **Cấp quyền / làm mới mic**.
2. Chọn **microphone cụ thể**, nhấn **Thu thử 5 giây** và nói một câu bình thường.
3. Nhấn **Nghe lại**. Player được đặt `muted=false`, `volume=1`; kiểm tra thực sự nghe thấy giọng của bạn.

Bài test chỉ dùng getUserMedia → MediaRecorder → Blob → audio player trong tab. Không có Whisper, Qwen, SpeechSynthesis hoặc VAD và không upload bản thu. Mặc định echo cancellation/noise suppression/auto gain **tắt riêng trong test**; có checkbox bật để so sánh hai lần thu. Màn hình hiện tên track thực, waveform/mức đầu vào, track settings, stream identity và số đo PCM của từng channel sau khi giải mã toàn bộ bản thu trong trình duyệt.

Meter và recorder độc lập: nếu AudioContext suspended hoặc meter lỗi, MediaRecorder vẫn thu trực tiếp từ MediaStream. Không giải phóng tracks cho đến sau dataavailable/onstop. Timer 5 giây không phụ thuộc meter. Bản thu có dung lượng vẫn có thể là PCM im lặng; chỉ đánh dấu có giọng khi chính người dùng nghe được. PCM khác 0 cũng có thể chỉ là nhiễu hoặc DC offset.

Nếu nghe im lặng: xem mic thực dùng, track enabled/muted/readyState, PCM RMS/peak/channel. Nếu PCM hoàn toàn 0, kiểm tra đúng input / mute / mức input thiết bị. Nếu PCM có tín hiệu nhưng loa im lặng, kiểm tra tab mute / loa / tai nghe / volume hệ điều hành. Thử so sánh xử lý âm thanh tắt/bật. Localhost và ngrok có quyền và device IDs riêng theo origin; không coi việc ID khác nhau giữa hai origin là lỗi capture.

## Cấu hình V2.2 trên Windows

Máy triển khai V2.2.6 dùng `AI_PROFILE=BALANCED` trong `.env` local. Biến `AI_PROFILE` của PowerShell có ưu tiên cao hơn khi chạy `npm run dev`. Profile ghi đè provider, model, context và TTL riêng lẻ. Developer Settings hiển thị cấu hình đang dùng và trạng thái nạp của model LM Studio được quản lý. Nếu muốn dùng cấu hình chuẩn, đặt một dòng `AI_PROFILE=ECO` hoặc `AI_PROFILE=BALANCED` trong `.env`. Có thể chọn tạm trong PowerShell với `$env:AI_PROFILE="BALANCED"` hoặc `$env:AI_PROFILE="ECO"`. Chạy `npm run stop` trước khi đổi, sau đó `npm run setup` khi cần chuẩn bị tài nguyên lần đầu và `npm run dev` để khởi động.

| Profile | Provider | Context | TTL khi rảnh | Tiếng Anh |
| --- | --- | ---: | ---: | --- |
| ECO | Ollama qwen3:4b | 2048 | 60 giây | Kokoro CPU nếu có |
| BALANCED | LM Studio qwen3-8b Q4_K_M | 8192 | 300 giây | Kokoro CPU |

Để `AI_PROFILE=` trống nếu muốn đặt riêng `LLM_PROVIDER=ollama` hoặc `LLM_PROVIDER=lmstudio`, model và giới hạn token. Context tối đa 32.768 cho LM Studio và 4.096 cho Ollama. Cả hai dùng JSON schema, tối đa một lượt AI đang xử lý và cùng thời hạn cho lần thử lại. Giá trị chưa đo được để trống. LM Studio qua OpenAI-compatible không nhất thiết trả thời gian sinh token.

BALANCED cần LM Studio với CLI `lms` và runtime CUDA cho GGUF. Setup kiểm tra `lms ls --json` trước khi tải đúng `lmstudio-community/Qwen3-8B-GGUF/Qwen3-8B-Q4_K_M.gguf`. Launcher gọi `lms server start --bind 127.0.0.1` nếu API chưa chạy. Không bật chia sẻ mạng. Server nạp phiên có tên riêng, một luồng sinh, tự nạp lại khi có câu hỏi sau TTL. `npm start` chỉ chạy web với provider đã chuẩn bị thủ công, không quản lý phiên LM Studio.

**Tạm nghỉ để chơi game hoặc làm việc nặng** — chạy `npm run ai:release`. Tab và bản thu trong RAM được giữ. Lượt tiếp theo có thể chậm hơn một chút do nạp lại model. Lệnh giải phóng worker chấm phát âm, model Whisper trong `stt.py`, cùng alias LM Studio hoặc model trên Ollama do launcher này khởi động (đối chiếu PID). Khi dùng daemon Ollama có sẵn, hãy để TTL xử lý. Không dùng lệnh unload tất cả. LM Studio và API dùng chung có thể tiếp tục chạy. Các worker Python nền (`stt`, `tts`, `pronunciation`) chạy ở mức ưu tiên `BelowNormal` để nhường CPU cho tác vụ chính.

### Giọng đọc

English là mặc định khi chưa có tùy chọn. Cài đặt → Voice Engine cho phép chọn Kokoro Local hoặc Browser Voice, nghe thử, điều chỉnh tốc độ và lưu lựa chọn. Deutsch vẫn dùng SpeechSynthesis. Khi Kokoro không sẵn sàng, trình duyệt tìm giọng phù hợp. Giọng browser có thể là dịch vụ online của hệ điều hành.

`npm run setup` cài [Kokoro ONNX](https://github.com/thewh1teagle/kokoro-onnx) dùng trọng số chuyển đổi từ [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), gói voice và Python riêng ở `.runtime/tts-env`. Có thể chạy riêng `powershell -ExecutionPolicy Bypass -File scripts/tts-setup.ps1`. Không tải lại lúc dev. TTS chạy loopback 8002, CPU hai luồng, một lượt mỗi lần. Gateway `GET /api/tts/voices` và `POST /api/tts` nhận text tối đa 600 ký tự, voice hợp lệ và speed 0.5–1.5. POST có cùng header với chat. Audio WAV được tạo trong RAM. Hết hạn chờ không ngắt cưỡng bức tác vụ ONNX đang chạy.

Khi TTS hoạt động, chạy `node --env-file=.env scripts/samples.mjs` để tạo WAV cho từng giọng English hợp lệ trong `.runtime/voice-samples/`. Runtime V2.3 có 28 giọng. UI chỉ tạo mẫu khi nhấn nghe thử.

### Đo độ trễ

[Xem kết quả V2.1 và phương pháp đo](BENCHMARK-V2.1.md).

Chạy `npm run benchmark` sau warm-up để đo 10 câu cố định, tám câu tiếng Anh qua Kokoro và hai lượt Đức. Nếu có fixture `.runtime/english-test.wav`, đo thêm ba lượt STT → chat → TTS. Kết quả trong `.runtime/<provider>-<engine>.json`. Dùng `npm run benchmark -- browser` để bỏ bước Kokoro. Đặt `PLAYWRIGHT_PATH` thành đường dẫn tuyệt đối tới module Playwright đã cài để đo đến sự kiện phát bằng Chrome headless và giọng local. CLI thuần Node không phát loa, các cột playback không có mẫu sẽ là null. Trình duyệt đo sự kiện `playing` hoặc `onstart` ở Developer Settings. Mỗi cấu hình nên chạy riêng, đợi 60 giây giữa các bộ test để tránh giới hạn POST. Benchmark hàng đợi cũ vẫn ở `scripts/benchmark.ps1`.

## Chọn bài luyện

Mở thanh bên, chọn Deutsch hoặc English, trình độ A1–B2 cho Deutsch hoặc A1–C2 cho English rồi chọn tình huống. Trên điện thoại, dùng nút góc trên bên trái. Nhấn **Nghe câu mở đầu** để nghe trước khi trả lời. Không cần gọi model cho bước này.

| ID | Tình huống | Vai của AI |
| --- | --- | --- |
| `free-talk` | Trò chuyện tự do | Bạn đồng hành |
| `introduction` | Làm quen | Người mới gặp |
| `daily-life` | Đời sống hằng ngày | Bạn bè |
| `restaurant` | Nhà hàng | Nhân viên phục vụ |
| `shopping` | Mua sắm | Người bán hàng |
| `travel` | Du lịch | Hướng dẫn viên |
| `job-interview` | Phỏng vấn xin việc | Nhà tuyển dụng |
| `ausbildung-interview` | Phỏng vấn Ausbildung, chỉ có trong Deutsch | Nhà tuyển dụng Đức |

Đổi ngôn ngữ, trình độ hoặc tình huống bắt đầu ngữ cảnh mới, kể cả khi quay lại lựa chọn cũ. Các bản thu và phản hồi trước vẫn nghe lại được. Thử lại dùng cấu hình và lịch sử ở đầu lượt gốc. Nếu đã sang lượt hoặc ngữ cảnh khác, kết quả thử lại được ghi nhãn riêng và không nhập vào lịch sử hiện tại. Khi đang thu, xử lý hoặc đọc, hãy nhấn nút dừng trước khi đổi bài. **Xóa hội thoại và các bản thu** giải phóng Blob URL và đưa bạn về câu mở đầu.

Trình duyệt lưu ngôn ngữ, trình độ, tình huống, giọng theo ngôn ngữ, tốc độ, tự phát và trạng thái thu gọn thanh bên trong `lingua.preferences`. Không lưu nội dung hội thoại hoặc âm thanh vào localStorage. Ưu tiên giọng local, sau đó de-DE hoặc en-US/en-GB. Tốc độ mặc định là 1.0× với English, 0.85× với Deutsch A1 và 0.95× với các mức Deutsch khác. Kéo thanh 0.5–1.5× hoặc chọn **Dùng tốc độ theo trình độ** để khôi phục.

### API

`POST /api/chat` nhận JSON với header `X-Demo-Request: 1` và `Content-Type: application/json`.

```json
{"language":"en","level":"B1","scenario":"restaurant","text":"I would like a cup of coffee.","history":[]}
```

Mặc định `de` và `free-talk` nếu bỏ qua hai trường tương ứng. Client chỉ gửi các cặp `{user, ai}` thuộc bài hiện tại. Server không lưu phiên. `public/catalog.js` chứa dữ liệu hiển thị chung. `prompts.mjs` chọn câu mở đầu, vai và hướng dẫn CEFR ở server. Ở trình độ B2–C2, khi câu đã đúng ngữ pháp, `feedback` có thể gợi ý ngắn một cách diễn đạt hoặc collocation tự nhiên hơn. STT, LLM và TTS dùng hàng đợi đơn luồng độc lập để không chặn chéo nhau. STT vẫn gửi audio thô đến `POST /api/transcribe?language=en` hoặc `?language=de`.

**Developer Settings** hiển thị số đo khi có dữ liệu. Client tính từ lúc gửi đến khi đọc xong JSON. Server tính từ lúc ra khỏi hàng đợi, gồm cả nhận dữ liệu và gọi dịch vụ. Queue được đo riêng. Inference của STT đo thời gian transcribe sau giải mã, LLM dùng thời gian sinh token của Ollama ở lần cuối. Dừng thu → TTS chỉ xuất hiện khi phát tự động báo `onstart` hoặc `playing`, không tính nghe lại.

## Độ nhạy tự động

Người dùng chưa có lựa chọn được dùng Tự động ngay khi mở mic. Các mức cũ được giữ nguyên. Hai bộ WebRTC VAD có cấu hình cố định trên cùng luồng PCM. Bộ nhạy nhận tín hiệu khuếch đại riêng, bộ thứ hai nhận tín hiệu gốc. Chỉ cập nhật nền sau 15 khung yên liên tiếp ngoài vùng đang xác nhận hoặc đã xác nhận giọng. Dùng trung vị và vùng trễ để tránh đổi theo từng tiếng động. Developer Settings chứa chẩn đoán và tùy chọn xử lý mic.

Chạy `node scripts/benchmark-auto.mjs` từ thư mục dự án với mẫu tiếng Anh tổng hợp `.runtime/english-test.wav` của audio integration. Kịch bản mô phỏng phòng yên, quạt, gõ phím, giọng nhỏ và thay đổi tiếng nền. Kết quả phụ thuộc mẫu WAV. Không dùng bản thu cá nhân.

## Nói chuyện với AI

Mở [Lingua Talk local](http://localhost:31789), hoặc dùng link ngrok đang chạy. Chọn **Đức / Anh** rồi thử:

1. Nhấn **microphone lớn** lần đầu và nói.
2. Chờ hết khoảng lặng (mặc định 2,5 giây) hoặc nhấn **Gửi** để kết thúc. Audio player xuất hiện ngay trong bubble của bạn; nhấn nút phát để nghe, kéo trên sóng âm để tua. Khi có lời nhận diện, chọn **Nghe đối chiếu** để nghe bản thu rồi giọng mẫu.
3. Whisper tự nhận diện và đặt transcript dưới player; Qwen trả lời rồi engine đã chọn phát giọng AI. Hệ thống chờ bạn nhấn mic cho lượt kế tiếp.

Smart Voice dùng WebRTC VAD trong trình duyệt. Chọn Thủ công để tự dừng từng lượt hoặc dùng chế độ rảnh tay để mic mở sau khi AI đọc xong. **Nhập text** mở ô nhập dự phòng; Cài đặt có **Hủy xử lý hiện tại · giữ bản thu** nếu cần hủy request hoặc dừng giọng AI.

Sửa ngữ pháp ngắn được đặt dưới câu AI khi model thực sự đề xuất thay đổi; câu không đổi không có một bubble nhận xét riêng. Transcript gốc vẫn được giữ trong chat; nếu chỉnh sửa/gửi lại bằng text thì đó là một bubble mới.

AI trả lời câu hỏi của người dùng trước, phản hồi nội dung khi người dùng chia sẻ và chỉ hỏi tiếp khi phù hợp. Không bắt buộc kết thúc mỗi lượt bằng câu hỏi. Tên trợ lý là Lingua Talk; tên/thông tin người dùng được lấy từ lịch sử hiện tại. Đây là hướng dẫn cho model, không bảo đảm mọi câu trả lời đều đúng ngữ cảnh.

**Cài đặt** chứa mic, cấp quyền, test 5 giây, giọng đọc, tốc độ, tự phát, hủy và xóa hội thoại. Thông số kỹ thuật và tùy chọn xử lý âm thanh nằm trong mục thu gọn. Mỗi lượt có player riêng và nút **Nhận diện lại** dùng đúng Blob gốc. Lỗi Whisper, timeout hoặc Qwen không xóa audio; lỗi hiện dưới bản thu tương ứng.

Nếu Qwen trả JSON sai cấu trúc, backend tự thử thêm một lần với cùng transcript/lịch sử, trong timeout chung. Nếu AI vẫn lỗi, bubble giữ transcript và hiện **Thử lại AI**, chỉ gửi lại text cho Qwen, không chạy Whisper lại. Lỗi nhận diện và lỗi AI trả lời có nhãn riêng; audio luôn được giữ.

MediaRecorder dùng trực tiếp stream của microphone đã chọn. Sau stop, chờ final dataavailable và onstop, tạo Blob/player rồi mới giải phóng tracks và gửi Whisper. Meter/waveform không quyết định khi nào dừng; meter lỗi không chặn recorder. Tab bị ẩn dừng và giữ bản thu. Voice thiếu/autoplay lỗi được báo ở câu AI; có nút nghe lại.

Nếu Giọng đọc trống trong Chrome: app chờ tối đa 2 giây cho danh sách giọng tải và có nút **Làm mới giọng đọc** trong Cài đặt. Thông báo phân biệt trình duyệt chưa cung cấp giọng nào với thiếu riêng English/German; lỗi phát có mã cụ thể như `not-allowed`. Không tự đổi sang giọng sai ngôn ngữ. Nếu sau làm mới vẫn không có giọng, cần kiểm tra giọng của hệ điều hành/trình duyệt hoặc dùng trình duyệt đã đọc được; app không cài giọng/model mới.

### Debug khi capture đã có giọng

Trong Cài đặt → Developer Cài đặt có device ID, track enabled/muted/readyState, dung lượng/thời lượng bản thu, RMS/peak và metadata PCM từ Whisper. Bản thu PCM im lặng hoàn toàn bị báo `SILENT_AUDIO`; Blob có bytes hoặc PCM khác 0 chưa chứng minh có giọng người dùng. VAD mặc định tắt tại Node và Whisper. Ngôn ngữ English truyền `language=en`, German truyền `language=de`; Whisper transcribe không dịch.

Không gửi từng MediaRecorder chunk cho Whisper. Mỗi bản thu/Blob URL được giữ riêng trong bộ nhớ tab kể cả khi ghi lượt mới hoặc đổi ngôn ngữ. Chỉ giải phóng URL khi xóa hội thoại hoặc rời trang; không lưu audio xuống ổ đĩa/database. Giọng OS/browser có thể là voice online; STT và LLM vẫn local.

## Cấu hình

`.env.example` liệt kê toàn bộ biến được hỗ trợ. `.env` không bị ghi đè khi chạy lại setup.

| Biến | Mặc định / ý nghĩa |
| --- | --- |
| PORT | 31789, web bind 127.0.0.1 |
| OLLAMA_MODEL | qwen3:4b |
| OLLAMA_URL | http://127.0.0.1:11434, bắt buộc loopback HTTP |
| STT_URL | http://127.0.0.1:8001, bắt buộc loopback HTTP |
| WHISPER_MODEL | `small`, `base`, `medium` (CPU INT8) hoặc `turbo` (CUDA INT8/FP16, tự lùi về Small CPU nếu thiếu GPU); beam 1, VAD tắt mặc định, language de/en theo lựa chọn hội thoại |
| STT_CPU_THREADS | 2, số luồng CPU tối đa khi Whisper chạy trên CPU |
| STT_IDLE_TTL_SECONDS | 180 (hoặc theo `AI_IDLE_TTL_SECONDS`), tự giải phóng Whisper khỏi RAM/VRAM khi rảnh; `0` để giữ cố định |
| AI_TIMEOUT_MS | 60000, gồm thời gian chờ queue + nhận body + upstream |
| AI_MAX_CONTEXT | 2048, cấu hình Ollama num_ctx, lịch sử tối đa 30 cặp hỏi đáp trong ngân sách context |
| AI_MAX_OUTPUT_TOKENS | 256 |
| AI_QUEUE_MAX | 10 request chờ cho mỗi dịch vụ (STT, LLM, TTS), tối đa một tác vụ đang chạy mỗi dịch vụ |
| AI_RATE_LIMIT | 30 POST/phút trên toàn ứng dụng, gồm cả STT và chat |

Không thêm AI_PARALLEL hoặc WHISPER_DEVICE/COMPUTE_TYPE vì prototype cố định một tác vụ AI và Whisper CPU INT8. URL upstream có thể đổi trong Node; script Windows khởi động Whisper/Ollama ở port mặc định 8001/11434. Đổi endpoint trong cấu hình nghĩa là phải tự vận hành service loopback tương ứng. Health xác nhận kết nối và model hiện diện; không chứng nhận chất lượng câu trả lời hoặc microphone.

## Kiểm thử

Trên Windows, chạy `npm run health` sau khi khởi động rồi thử các bước sau.

- Thu và nghe lại ở `/mic-test`, sau đó thử hai lượt riêng trên trang chính, kiểm tra waveform và player từng lượt.
- Đổi Deutsch sang English, chọn Nhà hàng B1, nhập “I would likes a coffee.”, mở/đóng gợi ý và nghe lại AI.
- Thử nhận diện lại bản thu Đức cũ. Kiểm tra lượt Anh tiếp theo vẫn theo vai phục vụ.
- Chọn Phỏng vấn xin việc C1, thử Gợi ý trả lời / Từ vựng, kiểm tra Phiếu ôn tập phiên (.md). Đổi sang Deutsch và thử Phỏng vấn Ausbildung B2.
- Hủy khi chờ AI, kiểm tra bản thu, rồi xóa hội thoại. Đổi giọng, tốc độ, tự phát, tải lại trang và kiểm tra tùy chọn còn lưu.
- Chạy các nhóm integration và audio cách nhau ít nhất một phút nếu tổng số POST vượt giới hạn cấu hình.


```powershell
npm run check
npm test
.\.runtime\tts-env\Scripts\python.exe test/tts_test.py
.\.venv\Scripts\python.exe -m py_compile stt.py
.\.venv\Scripts\python.exe test/stt_test.py
.\.venv\Scripts\python.exe test/audio_pipeline.py
.\scripts\benchmark.ps1
```

- `npm test`: mock backend/Ollama/STT và browser audio APIs; kiểm tra validation, timeout, queue, truy cập không login, ngôn ngữ, thu hai lần nhấn, player trước upload, giữ nhiều bản thu qua lỗi/dừng, TTS, test mic độc lập và cleanup. Không chứng nhận microphone vật lý.
- Python unit test: decoder audio thật, stats RMS/peak/duration, WAV hợp lệ, audio lỗi và vượt 30 giây; nạp model đã cache. `test/audio_pipeline.py` cần web/STT/Ollama đang chạy và hai fixture theo scripts/FIXTURE.md; kiểm tra Đức/Anh, WebM/Opus, MP4/AAC, silence/noise, debug VAD và STT → LLM. Codec test được chuyển mã trong RAM; không thu mic. Kết quả chỉ của mẫu public/synthetic nằm trong .runtime/audio-pipeline-results.json.
- Benchmark: API Ollama thật, lần lượt 1/2/5/10 request, lưu `benchmark-results.json` (ignored). p50/p95 dùng nearest rank trên từng batch nhỏ, gồm cả thời gian queue; đây là benchmark ứng dụng với AI chạy tuần tự, chưa đo giới hạn GPU. Rate limit dùng chung; đợi cửa sổ 60 giây nếu vừa gửi nhiều request.
- Integration Đức/Anh: sau khi có hai fixture trong `.runtime/` theo [scripts/FIXTURE.md](scripts/FIXTURE.md), chạy `node --env-file=.env scripts/integration.mjs`. Kiểm tra A1/A2/B1, JSON, một số correction, prompt injection mẫu, audio Đức thật và STT → LLM. Kết quả lưu `integration-results.json` (ignored).

Xem [AUDIT_REPORT.md](AUDIT_REPORT.md) để biết số đo và giới hạn đã kiểm chứng. Mic thật, loa/TTS thực tế, Chrome/Edge/Android/iOS và tunnel cần kiểm thử trên thiết bị; mock không chứng minh tương thích trình duyệt.

## Public bằng ngrok

Website hiện không yêu cầu đăng nhập theo yêu cầu chủ máy. Mở localhost hoặc link ngrok hiện có là vào thẳng; các biến DEMO_PASSWORD/ALLOW_WEAK_DEMO_PASSWORD cũ trong .env không còn được sử dụng. Không thay .env khi nâng cấp.

Cài ngrok từ nguồn chính thức nếu thiếu. Lấy token tại [ngrok dashboard](https://dashboard.ngrok.com/get-started/your-authtoken), nhập lệnh `ngrok config add-authtoken <token>` trong terminal riêng. Không gửi token vào chat/log/repository.

```powershell
.\scripts\tunnel.ps1
```

Script kiểm tra health và ngrok config rồi chỉ tunnel web; nhấn Ctrl+C để đóng. Không tunnel Whisper/Ollama. Dùng URL HTTPS ngrok; không có hộp thoại đăng nhập.

## Giới hạn

Dành cho demo nhóm nhỏ. Audio upload tối đa 6 MiB, client thu tối đa 120 giây, decoder giới hạn 121 giây để bù sai số codec. Giới hạn queue/rate dùng chung giữa người thử, không phải quota từng người. Timeout hủy HTTP tới upstream; inference native Whisper đã bắt đầu có thể tiếp tục tới khi hoàn tất. Lịch sử chỉ ở RAM/tab, không có tài khoản cá nhân hay lưu hội thoại.

Prompt và schema giảm lỗi nhưng không bảo đảm AI luôn sửa đúng, không bị prompt injection hay dùng ngữ pháp Đức hoàn hảo. Không dùng như chấm thi tự động. Số đo mẫu ngắn không chứng minh phục vụ 100–200 người. Đánh giá nhận tiếng Đức giọng Việt cần audio thực tế và người đánh giá.

`stop.ps1` dừng cả tunnel do project khởi động.

Tài liệu triển khai: [MediaRecorder stop/dataavailable](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stop), [AudioWorkletNode](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletNode/AudioWorkletNode), [faster-whisper VAD](https://github.com/SYSTRAN/faster-whisper#vad-filter).

Trang mic độc lập dùng [MediaRecorder.stream](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stream) để đối chiếu đúng MediaStream và [decodeAudioData](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData) để đo PCM trong RAM; volume/muted của player được đặt lại khi phát.
