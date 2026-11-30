"""Xuất bài Happy Birthday của mini game ra MIDI, MP3, MusicXML (khách xin 2026-11-23).

Mọi file dựng từ CHÍNH dữ liệu game (`server/app/services/game.py`: MELODY, BARS, SOUND, beat_time), nên khớp với bản
chơi trong game:
- `happy-birthday-aurora-game.mid`: đủ 4 vòng, vòng đầu nốt đen = 100, sau đó nhanh dần tới 200 (bản đồ nhịp đổi mỗi
  1/4 phách, mọi nốt của bài nằm trên lưới 1/4 phách nên thời điểm nốt đúng tuyệt đối với game).
- `happy-birthday-aurora-game.mp3`: cùng 4 vòng, dựng bằng bộ mẫu Salamander Grand Piano mà web dùng (CC BY 3.0,
  Alexander Holm): mỗi nốt lấy mẫu gần nhất, đổi cao độ bằng nội suy, giữ đúng độ dài game rồi nhả 0,3 giây.
- `happy-birthday-aurora-1-vong.mid`: một vòng ở nốt đen = 100 (dễ đưa vào phần mềm dựng nhạc).
- `happy-birthday-aurora.musicxml`: bản nhạc một vòng, hai khuông (giai điệu khóa Sol, đệm khóa Fa). PDF in từ file
  này bằng `render_sheet.js` (OpenSheetMusicDisplay trong Chrome).

Chạy (từ thư mục server, cần ffmpeg):
  .venv/Scripts/python ../tools/game-export/export_happy_birthday.py <thư mục ra>
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import mido
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server"))

from app.services import game  # noqa: E402

SAMPLES = ROOT / "web" / "public" / "audio" / "salamander"
SR = 44100
RELEASE_SEC = 0.3
TPQ = 480  # tick mỗi phách (nốt đen)
GRID = 4  # bản đồ nhịp đổi mỗi 1/4 phách


# ---------------------------------------------------------------- MIDI
def _beat_events() -> list[tuple[float, int, int, int]]:
    """(phách, midi, velocity 1..127, kênh) của mọi nốt, theo phách chứ không theo giây."""
    ev: list[tuple[float, int, float, float, int]] = []
    for r in range(game.ROUNDS):
        origin = float(r * game.ROUND_BEATS)
        beat = origin
        for midi, length in game.MELODY:
            ev.append((beat, midi, length * 0.92, 0.85, 0))
            beat += length
        for i, (bass, second, third) in enumerate(game.BARS):
            bar = origin + 1 + 3 * i
            ev.append((bar, bass, 0.92, 0.55, 1))
            for m in second:
                ev.append((bar + 1, m, 0.8 * 0.92, 0.36, 1))
            for m in third:
                ev.append((bar + 2, m, 0.8 * 0.92, 0.36, 1))
    return ev


def write_midi(path: Path, rounds: int, ramp: bool) -> None:
    mid = mido.MidiFile(ticks_per_beat=TPQ)
    tempo_track = mido.MidiTrack()
    mid.tracks.append(tempo_track)
    tempo_track.append(mido.MetaMessage("track_name", name="Happy Birthday - Aurora mini game", time=0))
    tempo_track.append(mido.MetaMessage("time_signature", numerator=3, denominator=4, time=0))
    tempo_track.append(mido.MetaMessage("key_signature", key="C", time=0))
    total_beats = game.ROUND_BEATS * rounds
    step = 1.0 / GRID
    last_tick = 0
    prev_tempo = None
    for k in range(int(total_beats * GRID)):
        b0 = k * step
        if ramp:
            sec = game.beat_time(b0 + step) - game.beat_time(b0)
        else:
            sec = step * 60.0 / game.START_BPM
        tempo = int(round(sec / step * 1_000_000))  # micro giây mỗi phách
        if tempo != prev_tempo:
            tick = int(round(b0 * TPQ))
            tempo_track.append(mido.MetaMessage("set_tempo", tempo=tempo, time=tick - last_tick))
            last_tick = tick
            prev_tempo = tempo

    names = {0: "Giai dieu (tay phai)", 1: "Dem (tay trai)"}
    for ch in (0, 1):
        tr = mido.MidiTrack()
        mid.tracks.append(tr)
        tr.append(mido.MetaMessage("track_name", name=names[ch], time=0))
        tr.append(mido.Message("program_change", program=0, channel=ch, time=0))
        msgs: list[tuple[int, int, mido.Message]] = []
        for beat, midi, length, vel, c in _beat_events():
            if c != ch or beat >= total_beats:
                continue
            on = int(round(beat * TPQ))
            off = int(round((beat + length) * TPQ))
            v = max(1, min(127, int(round(vel * 127))))
            msgs.append((on, 1, mido.Message("note_on", note=midi, velocity=v, channel=ch)))
            msgs.append((off, 0, mido.Message("note_off", note=midi, velocity=0, channel=ch)))
        msgs.sort(key=lambda x: (x[0], x[1]))
        t = 0
        for tick, _, m in msgs:
            tr.append(m.copy(time=tick - t))
            t = tick
    mid.save(path)


# ---------------------------------------------------------------- MP3
_SAMPLE_OFFSET = {"C": 0, "Ds": 3, "Fs": 6, "A": 9}


def _load_samples() -> dict[int, np.ndarray]:
    out: dict[int, np.ndarray] = {}
    for f in SAMPLES.glob("*.mp3"):
        name = f.stem
        pc = "Ds" if name.startswith("Ds") else "Fs" if name.startswith("Fs") else name[0]
        octave = int(name[len(pc):])
        midi = 12 * (octave + 1) + _SAMPLE_OFFSET[pc]
        raw = subprocess.run(
            ["ffmpeg", "-v", "error", "-i", str(f), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"],
            check=True,
            capture_output=True,
        ).stdout
        out[midi] = np.frombuffer(raw, dtype=np.float32).copy()
    return out


def _voice(samples: dict[int, np.ndarray], midi: int, dur: float, vel: float) -> np.ndarray:
    base = min(samples, key=lambda m: (abs(m - midi), m))
    src = samples[base]
    ratio = 2.0 ** ((midi - base) / 12.0)
    n_out = int((dur + RELEASE_SEC) * SR)
    pos = np.arange(n_out) * ratio
    pos = pos[pos < len(src) - 1]
    y = np.interp(pos, np.arange(len(src)), src).astype(np.float32)
    env = np.ones(len(y), dtype=np.float32)
    hold = int(dur * SR)
    if hold < len(y):
        rel = len(y) - hold
        env[hold:] = np.exp(-np.linspace(0, 6, rel)).astype(np.float32)
    return y * env * vel


def write_mp3(path: Path) -> float:
    samples = _load_samples()
    total = game.DURATION_SEC + 2.0
    mix = np.zeros(int(total * SR) + SR, dtype=np.float32)
    for n in game.SOUND:
        y = _voice(samples, n["midi"], n["duration"], n["velocity"])
        i = int(round(n["t"] * SR))
        mix[i : i + len(y)] += y
    mix = mix[: int(total * SR)]
    peak = float(np.max(np.abs(mix))) or 1.0
    mix *= 0.89 / peak  # đỉnh khoảng -1 dBFS
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
         "-codec:a", "libmp3lame", "-b:a", "192k",
         "-metadata", "title=Happy Birthday (Aurora mini game)",
         "-metadata", "artist=Mildred J. Hill, Patty S. Hill (1893), phan dem Aurora",
         "-metadata", "comment=Piano: Salamander Grand Piano, Alexander Holm, CC BY 3.0",
         str(path)],
        input=mix.tobytes(),
        check=True,
    )
    return total


# ---------------------------------------------------------------- MusicXML (một vòng)
def write_musicxml(path: Path) -> None:
    from music21 import chord, clef, key, layout, meter, metadata, note, stream, tempo

    def ql(b: float) -> float:
        return float(b)

    def nn(m: int, length: float) -> note.Note:
        # Note(int) tự gán dấu bình cho mọi nốt -> sheet đầy dấu bình thừa. Bài toàn phím trắng (Đô trưởng) nên bỏ hẳn.
        n = note.Note(m, quarterLength=ql(length))
        n.pitch.accidental = None
        return n

    def cc(ms: tuple[int, ...]) -> chord.Chord:
        c = chord.Chord(list(ms), quarterLength=1.0)
        for p in c.pitches:
            p.accidental = None
        return c

    score = stream.Score()
    score.insert(0, metadata.Metadata())
    score.metadata.title = "Happy Birthday to You"
    score.metadata.composer = "Mildred J. Hill, Patty S. Hill (1893)"
    score.metadata.movementName = "Bản dùng trong mini game Aurora"

    rh = stream.Part()
    rh.partName = "Piano"
    lh = stream.Part()

    # Giai điệu: ô lấy đà 1 phách rồi 8 ô 3/4
    mel = list(game.MELODY)
    pick = stream.Measure(number=0)
    pick.insert(0, clef.TrebleClef())
    pick.insert(0, key.KeySignature(0))
    pick.insert(0, meter.TimeSignature("3/4"))
    pick.insert(0, tempo.MetronomeMark(number=int(game.START_BPM), referent=note.Note(type="quarter")))
    i = 0
    used = 0.0
    while used < 1.0:
        m, b = mel[i]
        pick.append(nn(m, b))
        used += b
        i += 1
    pick.paddingLeft = 3.0 - used
    rh.append(pick)
    for bar in range(len(game.BARS)):
        ms = stream.Measure(number=bar + 1)
        used = 0.0
        while used < 3.0 - 1e-9 and i < len(mel):
            m, b = mel[i]
            ms.append(nn(m, b))
            used += b
            i += 1
        rh.append(ms)

    # Đệm: ô lấy đà là dấu lặng 1 phách, sau đó bass + hợp âm + hợp âm
    lpick = stream.Measure(number=0)
    lpick.insert(0, clef.BassClef())
    lpick.insert(0, key.KeySignature(0))
    lpick.insert(0, meter.TimeSignature("3/4"))
    lpick.append(note.Rest(quarterLength=1.0))
    lpick.paddingLeft = 2.0
    lh.append(lpick)
    for bar, (bass, second, third) in enumerate(game.BARS):
        ms = stream.Measure(number=bar + 1)
        ms.append(nn(bass, 1.0))
        ms.append(cc(second))
        ms.append(cc(third))
        lh.append(ms)

    score.insert(0, rh)
    score.insert(0, lh)
    score.insert(0, layout.StaffGroup([rh, lh], symbol="brace", barTogether=True))
    score.write("musicxml", fp=str(path))


def main() -> None:
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "happy-birthday-export")
    out.mkdir(parents=True, exist_ok=True)
    write_midi(out / "happy-birthday-aurora-game.mid", game.ROUNDS, ramp=True)
    write_midi(out / "happy-birthday-aurora-1-vong.mid", 1, ramp=False)
    total = write_mp3(out / "happy-birthday-aurora-game.mp3")
    write_musicxml(out / "happy-birthday-aurora.musicxml")
    print(f"game: {game.DURATION_SEC} giây, {len(game.SOUND)} nốt; mp3 {total:.1f} giây; thư mục {out}")


if __name__ == "__main__":
    main()
