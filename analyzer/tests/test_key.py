from pianoai_analyzer.theory.key import (
    MAJOR_PROFILE,
    MINOR_PROFILE,
    estimate_key,
    estimate_key_from_notes,
    pitch_class_histogram,
    rank_keys,
)
from pianoai_analyzer.theory.notes import RawNote


def _notes(counts: dict[int, int]) -> list[RawNote]:
    """`counts[pc]` nốt ở mỗi cao độ; độ dài/velocity khác nhau để chắc chắn chỉ số lượng nốt được tính."""
    out = []
    for pc, n in counts.items():
        out += [RawNote(60 + pc, float(i), 0.1 + 0.3 * i, 0.2 + 0.1 * (i % 5)) for i in range(n)]
    return out


def test_profiles_have_12_values():
    assert len(MAJOR_PROFILE) == 12 and len(MINOR_PROFILE) == 12


def test_profile_itself_is_detected():
    k = estimate_key(list(MAJOR_PROFILE))
    assert k.label == "C" and k.mode == "major"
    rolled = list(MINOR_PROFILE[-7:] + MINOR_PROFILE[:-7])  # chủ âm tại pc 7 → Gm
    assert estimate_key(rolled).label == "Gm"


def test_histogram_counts_notes_not_duration():
    notes = [RawNote(60, 0.0, 5.0, 1.0), RawNote(62, 0.0, 0.05, 0.1), RawNote(74, 1.0, 0.05, 0.1)]
    h = pitch_class_histogram(notes)
    assert h[0] == 1 and h[2] == 2 and h.sum() == 3


def test_c_major_scale_with_tonic_triad():
    k = estimate_key_from_notes(_notes({0: 4, 2: 1, 4: 3, 5: 1, 7: 3, 9: 1, 11: 1}))
    assert k.label == "C"


def test_a_minor_harmonic():
    k = estimate_key_from_notes(_notes({9: 4, 11: 1, 0: 2, 2: 1, 4: 3, 5: 1, 8: 1}))
    assert k.label == "Am"


def test_empty_returns_none():
    assert estimate_key([0.0] * 12) is None
    assert rank_keys([1.0] * 12) == []
