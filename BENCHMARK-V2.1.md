# Lingua Talk V2.1 trên Windows

Máy đo dùng Ryzen 5 7500F (6 nhân, 12 luồng), 31,66 GiB RAM hệ điều hành nhìn thấy và RTX 5060 Ti 16.311 MiB. Python 3.11.9, Ollama 0.40.21, LM Studio CLI f2451dc. Mỗi lần chỉ chạy một LLM. Whisper Small CPU INT8 dùng bốn luồng. Kokoro ONNX 0.5.0 dùng CPU, hai luồng nội bộ và một yêu cầu tại một thời điểm.

## Kết quả warm

Các cặp số là P50 / P95 theo nearest rank, đơn vị ms. Cùng 10 câu trong `scripts/latency.mjs` gồm 8 câu Anh và 2 câu Đức. Cùng lịch sử đầu vào cho từng cấu hình. Cửa sổ context là 2048 với ECO và 3072 với BALANCED. Đầu ra có thể khác độ dài. Dùng cổng loopback 31876 riêng cho các lần so sánh và nâng giới hạn POST riêng cho tiến trình đo. Giữ giới hạn 30 POST/phút của ứng dụng.

| Chỉ số | ECO Browser | ECO Kokoro | BALANCED Kokoro |
| --- | ---: | ---: | ---: |
| Chat qua HTTP, 10 lượt | 658 / 949 | 590 / 874 | 801 / 1471 |
| Kokoro qua HTTP, 8 câu Anh | — | 2264 / 3835 | 1560 / 4210 |
| Gửi text → sự kiện phát, 8 câu Anh | 787 / 970 | 2835 / 4754 | 2500 / 5377 |
| STT fixture tiếng Anh, 3 lượt | 1471 / 1498 | 1270 / 1272 | 1216 / 1315 |
| Gửi fixture → sự kiện phát, 3 lượt | 2001 / 2003 | 2743 / 3037 | 3198 / 3340 |

Đo toàn chuỗi bằng một đồng hồ từ lúc gửi file, dùng chính transcript và reply trả về. Không cộng phân vị của các bước. Chrome headless dừng ngay tại `onstart` hoặc `playing`. Browser không có phép đo riêng cho thời gian tổng hợp. Chrome cung cấp ba giọng Anh local, thiếu giọng Đức local nên hai câu Đức chỉ tính chat. Không kiểm chứng loa, mic vật lý hoặc chất lượng nghe. Với ba mẫu, P95 là giá trị lớn nhất và chưa đủ để dự báo tải thực. Một lượt chạy lại qua `npm run benchmark` với ECO Kokoro ở port mặc định cho trung vị toàn chuỗi 2752 ms.

## Model

- Trước khi sửa, chạy benchmark hàng đợi tại 3601f52. Cả 18 yêu cầu thành công. Một yêu cầu đơn mất 722 ms. Batch 10 có P95 4395 ms gồm chờ queue. STT 1367 ms. Probe streaming trực tiếp riêng trên Ollama 4B cho load 1966 ms, TTFT nguội 2007 ms, nóng 36 ms. Probe không giới hạn đầu ra như ứng dụng nên không dùng tổng thời gian probe để so sánh chat.
- Warm-up từ trạng thái chưa nạp mất 2203 ms với Ollama 4B và 11596 ms với LM Studio 8B lần đầu, 4230 ms khi chạy lại launcher với cache hệ điều hành. Đây là thời gian gồm nạp và sinh JSON. Sau release, câu C2 đầu tiên trên 8B mất 4645 ms.
- Ollama báo trung vị 114 và 111 token/s lần lượt cho hai nhóm. LM Studio không báo thời gian decode trong kết quả JSON. Probe streaming bổ sung 10 lượt qua OpenAI-compatible, cùng schema, TTFT trung vị 92 ms, P95 189 ms. Ước tính trung vị 74 token/s từ số completion token trừ một chia cho thời gian sau chunk đầu. Không có chunk reasoning, 10/10 reply hợp lệ.
- File 8B là `lmstudio-community/Qwen3-8B-GGUF/Qwen3-8B-Q4_K_M.gguf`, 5.027.783.968 byte. Kiểm tra bằng `lms ls --json` và `lms ps --json`. Model dùng một phiên riêng, parallel 1. Không tạo bản sao Ollama.

## Tài nguyên

Mẫu toàn máy bằng psutil và nvidia-smi khoảng mỗi giây khi chạy, mỗi 15 giây khi chờ TTL. Các ứng dụng khác vẫn hoạt động. CPU khi chờ có trung vị khoảng 33%. Mức đỉnh lấy theo mẫu, có thể bỏ lỡ tải ngắn.

| Cấu hình | VRAM trước / đỉnh / sau TTL (MiB) | CPU trung vị / đỉnh | RAM đỉnh (MiB) | GPU đỉnh |
| --- | --- | --- | ---: | ---: |
| ECO Browser | 1425 / 4380 / chung phiên ECO | 56,3% / 92% | 20227 | 95% |
| ECO Kokoro | chung phiên ECO / 4390 / 1435 | 49,6% / 75,3% | 20552 | 96% |
| BALANCED Kokoro | 1429 / 6644 / 1433 | 42,5% / 74,8% | 24844 | 95% |

Sau TTL 60 và 300 giây, VRAM về gần mức ban đầu. Chênh lệch đỉnh BALANCED so với trước khi nạp khoảng 5,09 GiB. Chưa đo độ mượt khi chơi game đồng thời.

**Khuyến nghị** Giữ ECO làm mặc định. Chọn Browser Voice khi ưu tiên tốc độ phản xạ. Với Kokoro, độ dài câu trả lời ảnh hưởng lớn đến thời gian chờ WAV. Nghe sáu file mẫu trước khi chọn giọng. Thử BALANCED cho thảo luận C1–C2 khi có đủ tài nguyên và đánh giá nội dung bằng người dùng thật.
