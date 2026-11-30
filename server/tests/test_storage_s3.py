"""S3Storage với client giả (không gọi mạng). Kiểm tra đúng các lời gọi S3 mà Supabase hỗ trợ."""

import io
from pathlib import Path

import pytest

from app.services.storage import FileTooLarge, S3Storage, StorageError


class NotFound(Exception):
    def __init__(self, code: str = "NoSuchKey"):
        super().__init__(code)
        self.response = {"Error": {"Code": code}}


class FakeS3:
    def __init__(self, page_size: int = 2):
        self.objects: dict[tuple[str, str], bytes] = {}
        self.page_size = page_size
        self.calls: list[str] = []

    def put_object(self, Bucket, Key, Body):
        self.calls.append("put_object")
        self.objects[(Bucket, Key)] = bytes(Body)

    def upload_file(self, Filename, Bucket, Key):
        self.calls.append("upload_file")
        self.objects[(Bucket, Key)] = Path(Filename).read_bytes()

    def get_object(self, Bucket, Key):
        self.calls.append("get_object")
        if (Bucket, Key) not in self.objects:
            raise NotFound()
        return {"Body": io.BytesIO(self.objects[(Bucket, Key)])}

    def head_object(self, Bucket, Key):
        self.calls.append("head_object")
        if (Bucket, Key) not in self.objects:
            raise NotFound("404")
        return {}

    def delete_object(self, Bucket, Key):
        self.calls.append("delete_object")
        self.objects.pop((Bucket, Key), None)

    def list_objects_v2(self, Bucket, Prefix, ContinuationToken=None):
        self.calls.append("list_objects_v2")
        keys = sorted(k for b, k in self.objects if b == Bucket and k.startswith(Prefix))
        start = int(ContinuationToken or 0)
        page = keys[start : start + self.page_size]
        truncated = start + self.page_size < len(keys)
        out = {"Contents": [{"Key": k} for k in page], "IsTruncated": truncated}
        if truncated:
            out["NextContinuationToken"] = str(start + self.page_size)
        return out

    def delete_objects(self, Bucket, Delete):
        self.calls.append("delete_objects")
        for o in Delete["Objects"]:
            self.objects.pop((Bucket, o["Key"]), None)

    def download_file(self, Bucket, Key, Filename):
        self.calls.append("download_file")
        if (Bucket, Key) not in self.objects:
            raise NotFound("404")
        Path(Filename).write_bytes(self.objects[(Bucket, Key)])


@pytest.fixture
def s3(tmp_path):
    fake = FakeS3()
    return S3Storage(bucket="core-piano-files", cache_dir=tmp_path / "cache", client=fake), fake


def test_save_read_exists(s3):
    storage, fake = s3
    storage.save_bytes("songs/a/song.mid", b"MThd")
    assert storage.exists("songs/a/song.mid")
    assert storage.read_bytes("songs/a/song.mid") == b"MThd"
    assert not storage.exists("songs/a/khong-co.mid")
    with pytest.raises(StorageError):
        storage.read_bytes("songs/a/khong-co.mid")


def test_save_stream_keeps_local_cache_and_enforces_limit(s3):
    storage, fake = s3
    n = storage.save_stream("jobs/j1/input.mp3", io.BytesIO(b"x" * 10), max_bytes=100)
    assert n == 10
    assert fake.objects[("core-piano-files", "jobs/j1/input.mp3")] == b"x" * 10
    # ffprobe cần file local ngay sau upload: không phải tải lại
    path = storage.local_path("jobs/j1/input.mp3")
    assert path.read_bytes() == b"x" * 10
    assert "download_file" not in fake.calls
    with pytest.raises(FileTooLarge):
        storage.save_stream("jobs/j2/input.mp3", io.BytesIO(b"x" * 101), max_bytes=100)
    assert ("core-piano-files", "jobs/j2/input.mp3") not in fake.objects


def test_local_path_downloads_when_not_cached(s3):
    storage, fake = s3
    fake.objects[("core-piano-files", "jobs/j3/input.wav")] = b"RIFF"
    assert storage.local_path("jobs/j3/input.wav").read_bytes() == b"RIFF"
    assert "download_file" in fake.calls
    with pytest.raises(StorageError):
        storage.local_path("jobs/khong-co/input.wav")


def test_delete_prefix_paginates(s3):
    storage, fake = s3
    for name in ("a", "b", "c", "d", "e"):
        storage.save_bytes(f"songs/s1/{name}.bin", b"1")
    storage.save_bytes("songs/s10/giu-lai.bin", b"1")
    storage.delete("songs/s1")
    assert not any(k.startswith("songs/s1/") for _, k in fake.objects)
    assert ("core-piano-files", "songs/s10/giu-lai.bin") in fake.objects


def test_invalid_keys_rejected(s3):
    storage, _ = s3
    for bad in ("../x", "/abs", "a//b", "c:\\x"):
        with pytest.raises(StorageError):
            storage.save_bytes(bad, b"1")
