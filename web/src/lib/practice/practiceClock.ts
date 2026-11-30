/**
 * Đồng hồ luyện tập: ánh xạ thời gian thực (giây, performance.now()/1000) ↔ thời gian trong bài.
 * Hỗ trợ tạm dừng, tua, đổi tốc độ (tempo factor), lặp đoạn A–B và bù độ trễ thiết bị.
 */
export interface LoopRange {
  start: number;
  end: number;
}

export class PracticeClock {
  private anchorWall = 0;
  private anchorSong = 0;
  private _playing = false;
  private _tempo = 1;
  private _loop: LoopRange | null = null;
  /** Độ trễ input (giây) - trừ khỏi thời điểm nhấn để bù trễ thiết bị. Đo bằng bước hiệu chỉnh. */
  latencyOffset = 0;

  constructor(private readonly now: () => number = () => performance.now() / 1000) {}

  get playing(): boolean {
    return this._playing;
  }

  get tempo(): number {
    return this._tempo;
  }

  get loop(): LoopRange | null {
    return this._loop;
  }

  /** Thời điểm hiện tại trong bài (giây). */
  songTime(): number {
    return this._playing ? this.anchorSong + (this.now() - this.anchorWall) * this._tempo : this.anchorSong;
  }

  /** Đổi thời điểm thực của một sự kiện input sang thời gian bài, đã bù trễ. */
  toSongTime(wallTime: number): number {
    const t = wallTime - this.latencyOffset;
    return this._playing ? this.anchorSong + (t - this.anchorWall) * this._tempo : this.anchorSong;
  }

  play(): void {
    if (this._playing) return;
    this.anchorWall = this.now();
    this._playing = true;
  }

  pause(): void {
    if (!this._playing) return;
    this.anchorSong = this.songTime();
    this._playing = false;
  }

  /** Cho phép giá trị âm (đếm nhịp vào trước khi bài bắt đầu). */
  seek(songTime: number): void {
    this.anchorSong = songTime;
    this.anchorWall = this.now();
  }

  setTempo(factor: number): void {
    if (!(factor > 0)) throw new Error(`Tempo factor phải > 0, nhận ${factor}`);
    this.anchorSong = this.songTime();
    this.anchorWall = this.now();
    this._tempo = factor;
  }

  setLoop(loop: LoopRange | null): void {
    if (loop && !(loop.end > loop.start)) throw new Error("Đoạn lặp không hợp lệ: end phải > start");
    this._loop = loop;
  }

  /**
   * Gọi mỗi frame. Nếu vượt cuối đoạn lặp thì quay về đầu đoạn.
   * @returns true nếu vừa quay vòng.
   */
  tick(): boolean {
    if (!this._loop || !this._playing) return false;
    if (this.songTime() >= this._loop.end) {
      this.seek(this._loop.start);
      return true;
    }
    return false;
  }
}
