/**
 * Lớp CSS dùng chung của footer. Để ở file thường (không "use client"): hằng số export từ file client khi dùng trong
 * component máy chủ (AppFooter) bị biến thành tham chiếu client, ra chuỗi "function() { throw ... }" trong class
 * (gặp 2026-11-23, dòng giờ hỗ trợ cao 36 px thay vì 28 px).
 */
export const FOOTER_HEADING = "text-[11px] font-semibold uppercase tracking-[0.16em] text-on-stage-muted";
/**
 * Mỗi dòng ở mọi cột footer cao đúng 28 px, cách nhau 8 px (user 2026-11-23: "các dòng thiết kế cho thẳng hàng"). Trước
 * đó cột Liên hệ có biểu tượng nên dòng cao hơn cột liên kết 3 px, càng xuống càng lệch.
 */
export const FOOTER_LIST = "flex flex-col gap-2 text-sm max-md:mb-6";
/**
 * Mỗi cột footer là subgrid 2 hàng dùng chung (hàng tiêu đề, hàng nội dung), nên logo nằm cùng hàng với các tiêu đề
 * cột và đoạn giới thiệu bắt đầu đúng ngang dòng liên kết đầu tiên (user 2026-11-23: "footer chưa thẳng hàng").
 * Tiêu đề canh đáy hàng, ngang đáy logo.
 */
export const FOOTER_COLUMN = "row-span-2 grid grid-rows-subgrid";
export const FOOTER_HEADING_CELL = "self-end";
export const FOOTER_ROW = "flex h-7 items-center";
