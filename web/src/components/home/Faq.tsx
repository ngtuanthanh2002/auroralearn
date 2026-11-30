import { ChevronDown } from "lucide-react";

/**
 * Câu hỏi thường gặp ở trang chủ (khối "COMMON QUESTIONS" của mẫu MelodyMentor: 2 cột, mục đang mở nền mint).
 * Dùng <details> nên không cần JavaScript. Mỗi câu trả lời lấy từ sổ tay sản phẩm `server/app/prompts/chat_kb.md`
 * (viết từ mã nguồn và phép đo thật); đổi hành vi sản phẩm thì sửa cả hai nơi.
 */
export interface FaqItem {
  q: string;
  a: string;
}

export function Faq({ items }: { items: FaqItem[] }) {
  const half = Math.ceil(items.length / 2);
  const cols = [items.slice(0, half), items.slice(half)];
  return (
    <div className="grid gap-4 md:grid-cols-2 md:gap-x-6">
      {cols.map((col, ci) => (
        // Như accordion của mẫu: cột trái trượt từ trái, cột phải trượt từ phải.
        <div key={ci} className="flex flex-col gap-3" data-reveal={ci === 0 ? "fade-left" : "fade-right"} data-reveal-delay="300">
          {col.map((it, i) => (
            <details
              key={it.q}
              open={ci === 0 && i === 0}
              className="group overflow-hidden rounded-2xl border-2 border-brand bg-surface shadow-[3px_3px_0_var(--brand)] transition-shadow open:shadow-[5px_5px_0_var(--brand)]"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-5 text-[15px] font-bold text-ink transition-colors hover:bg-surface-2 group-open:bg-sun [&::-webkit-details-marker]:hidden">
                {it.q}
                <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-brand bg-white transition-colors group-open:bg-mint">
                  <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
                </span>
              </summary>
              <p className="px-5 pb-5 pt-3 text-sm leading-[1.8] text-ink-muted">{it.a}</p>
            </details>
          ))}
        </div>
      ))}
    </div>
  );
}
