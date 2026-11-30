import { describe, expect, test } from "vitest";
import { lessonMusicXml, pitchXml, splitMeasures } from "./musicxml";

describe("MusicXML cho hình khuông nhạc", () => {
  test("cao độ: Đô giữa là C4, Đô thăng có alter 1, nốt dưới Đô giữa thuộc quãng tám 3", () => {
    expect(pitchXml(60)).toBe("<pitch><step>C</step><octave>4</octave></pitch>");
    expect(pitchXml(61)).toBe("<pitch><step>C</step><alter>1</alter><octave>4</octave></pitch>");
    expect(pitchXml(59)).toBe("<pitch><step>B</step><octave>3</octave></pitch>");
  });

  test("xếp ô nhịp 4/4: 8 nốt đen thành 2 ô, nốt tròn chiếm trọn một ô", () => {
    const eight = Array.from({ length: 8 }, (_, i) => ({ midi: 60 + i }));
    expect(splitMeasures(eight).map((m) => m.length)).toEqual([4, 4]);
    const mixed = [{ midi: 60, type: "whole" as const }, { midi: 62, type: "half" as const }, { midi: 64, type: "half" as const }, { midi: 65 }];
    expect(splitMeasures(mixed).map((m) => m.length)).toEqual([1, 2, 1]);
    expect(splitMeasures([])).toEqual([[]]);
  });

  test("tài liệu có khóa Sol hoặc khóa Fa, lời ca là tên nốt, dấu thăng được ghi", () => {
    const xml = lessonMusicXml({ clef: "treble", notes: [{ midi: 60, label: "Đô" }, { midi: 61, label: "Đô#" }] });
    expect(xml).toContain("<sign>G</sign><line>2</line>");
    expect(xml).toContain("<text>Đô</text>");
    expect(xml).toContain("<accidental>sharp</accidental>");
    expect(xml).toContain('<measure number="1">');
    expect(xml.match(/<measure /g)).toHaveLength(1);
    const bass = lessonMusicXml({ clef: "bass", notes: [{ midi: 48 }] });
    expect(bass).toContain("<sign>F</sign><line>4</line>");
    expect(bass).toContain("<octave>3</octave>");
  });

  test("ký tự đặc biệt trong nhãn được thoát", () => {
    expect(lessonMusicXml({ clef: "treble", notes: [{ midi: 60, label: "a<b&c" }] })).toContain("<text>a&lt;b&amp;c</text>");
  });
});
