"""Lớp lưu trữ file.

- `LocalStorage`: thư mục local `server/data/files/` (dev, test).
- `S3Storage`: Supabase Storage qua API tương thích S3 (production). Theo docs Supabase:
  endpoint `https://<project-ref>.storage.supabase.co/storage/v1/s3`, region = region của project,
  bắt buộc path-style (botocore: `Config(s3={"addressing_style": "path"})`); hỗ trợ PutObject, GetObject,
  HeadObject, DeleteObject(s), ListObjectsV2. S3 access key bỏ qua RLS → chỉ dùng phía server.
  Supabase Storage KHÔNG có versioning: file xoá là mất hẳn.
"""

from __future__ import annotations

import shutil
import tempfile
from abc import ABC, abstractmethod
from pathlib import Path, PurePosixPath
from typing import Any, BinaryIO, Optional


class StorageError(Exception):
    pass


class FileTooLarge(StorageError):
    pass


CHUNK = 1024 * 1024


def validate_key(key: str) -> tuple[str, ...]:
    # Tách thủ công theo "/": PurePosixPath gộp "a//b" thành "a/b", nhưng trên S3 đó là 2 khóa khác nhau.
    parts = tuple(key.split("/"))
    if not key or any(p in ("", ".", "..") or ":" in p or "\\" in p for p in parts):
        raise StorageError(f"Khóa lưu trữ không hợp lệ: {key!r}")
    return tuple(PurePosixPath(*parts).parts)


def copy_limited(stream: BinaryIO, dest: BinaryIO, max_bytes: int) -> int:
    total = 0
    while True:
        chunk = stream.read(CHUNK)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise FileTooLarge(f"File vượt quá {max_bytes} byte")
        dest.write(chunk)
    return total


class Storage(ABC):
    """Khóa (key) dạng đường dẫn POSIX tương đối, ví dụ `jobs/<id>/input.mp3`."""

    @abstractmethod
    def save_bytes(self, key: str, data: bytes) -> None: ...

    @abstractmethod
    def save_stream(self, key: str, stream: BinaryIO, max_bytes: int) -> int:
        """Ghi từ stream, dừng và xóa file nếu vượt `max_bytes`. Trả số byte đã ghi."""

    @abstractmethod
    def read_bytes(self, key: str) -> bytes: ...

    @abstractmethod
    def exists(self, key: str) -> bool: ...

    @abstractmethod
    def delete(self, key: str) -> None:
        """Xoá file `key`, hoặc mọi file có tiền tố `key/` (thư mục)."""

    @abstractmethod
    def local_path(self, key: str) -> Path:
        """Đường dẫn file trên đĩa (cho công cụ ngoài như ffprobe/kaggle CLI).
        Bản S3 tải về thư mục cache."""


class LocalStorage(Storage):
    def __init__(self, root: Path) -> None:
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        return self.root.joinpath(*validate_key(key))

    def save_bytes(self, key: str, data: bytes) -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def save_stream(self, key: str, stream: BinaryIO, max_bytes: int) -> int:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            with path.open("wb") as f:
                return copy_limited(stream, f, max_bytes)
        except BaseException:
            path.unlink(missing_ok=True)
            raise

    def read_bytes(self, key: str) -> bytes:
        path = self._path(key)
        if not path.is_file():
            raise StorageError(f"Không tìm thấy: {key}")
        return path.read_bytes()

    def exists(self, key: str) -> bool:
        return self._path(key).is_file()

    def delete(self, key: str) -> None:
        path = self._path(key)
        if path.is_dir():
            shutil.rmtree(path, ignore_errors=True)
        else:
            path.unlink(missing_ok=True)

    def local_path(self, key: str) -> Path:
        return self._path(key)


def _is_not_found(exc: BaseException) -> bool:
    response = getattr(exc, "response", None)
    code = (response or {}).get("Error", {}).get("Code") if isinstance(response, dict) else None
    return code in ("404", "NoSuchKey", "NotFound")


class S3Storage(Storage):
    def __init__(
        self,
        *,
        bucket: str,
        cache_dir: Path,
        endpoint_url: Optional[str] = None,
        region: Optional[str] = None,
        access_key_id: Optional[str] = None,
        secret_access_key: Optional[str] = None,
        client: Any = None,
    ) -> None:
        if client is None:
            import boto3
            from botocore.config import Config

            client = boto3.client(
                "s3",
                endpoint_url=endpoint_url,
                region_name=region,
                aws_access_key_id=access_key_id,
                aws_secret_access_key=secret_access_key,
                config=Config(s3={"addressing_style": "path"}),
            )
        self.client = client
        self.bucket = bucket
        self.cache_dir = Path(cache_dir).resolve()
        self.cache_dir.mkdir(parents=True, exist_ok=True)

    def _cache_path(self, key: str) -> Path:
        return self.cache_dir.joinpath(*validate_key(key))

    def save_bytes(self, key: str, data: bytes) -> None:
        validate_key(key)
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data)
        self._cache_path(key).unlink(missing_ok=True)

    def save_stream(self, key: str, stream: BinaryIO, max_bytes: int) -> int:
        cache = self._cache_path(key)
        cache.parent.mkdir(parents=True, exist_ok=True)
        tmp = tempfile.NamedTemporaryFile(delete=False, dir=cache.parent, suffix=".part")
        tmp_path = Path(tmp.name)
        try:
            with tmp:
                total = copy_limited(stream, tmp, max_bytes)
            self.client.upload_file(str(tmp_path), self.bucket, key)
            # Giữ bản cache: route upload audio gọi ffprobe ngay sau khi lưu.
            tmp_path.replace(cache)
            return total
        except BaseException:
            tmp_path.unlink(missing_ok=True)
            raise

    def read_bytes(self, key: str) -> bytes:
        validate_key(key)
        try:
            obj = self.client.get_object(Bucket=self.bucket, Key=key)
        except Exception as e:
            if _is_not_found(e):
                raise StorageError(f"Không tìm thấy: {key}") from e
            raise
        return obj["Body"].read()

    def exists(self, key: str) -> bool:
        validate_key(key)
        try:
            self.client.head_object(Bucket=self.bucket, Key=key)
            return True
        except Exception as e:
            if _is_not_found(e):
                return False
            raise

    def delete(self, key: str) -> None:
        validate_key(key)
        self.client.delete_object(Bucket=self.bucket, Key=key)
        # Liệt kê HẾT khóa trước rồi mới xóa: xóa xen giữa các trang làm lệch phân trang và sót file.
        prefix = key + "/"
        keys: list[dict[str, str]] = []
        token: Optional[str] = None
        while True:
            kwargs: dict[str, Any] = {"Bucket": self.bucket, "Prefix": prefix}
            if token:
                kwargs["ContinuationToken"] = token
            page = self.client.list_objects_v2(**kwargs)
            keys.extend({"Key": o["Key"]} for o in page.get("Contents", []))
            if not page.get("IsTruncated"):
                break
            token = page.get("NextContinuationToken")
        for i in range(0, len(keys), 1000):
            self.client.delete_objects(Bucket=self.bucket, Delete={"Objects": keys[i : i + 1000], "Quiet": True})
        cache = self._cache_path(key)
        if cache.is_dir():
            shutil.rmtree(cache, ignore_errors=True)
        else:
            cache.unlink(missing_ok=True)

    def local_path(self, key: str) -> Path:
        cache = self._cache_path(key)
        if not cache.is_file():
            cache.parent.mkdir(parents=True, exist_ok=True)
            try:
                self.client.download_file(self.bucket, key, str(cache))
            except Exception as e:
                cache.unlink(missing_ok=True)
                if _is_not_found(e):
                    raise StorageError(f"Không tìm thấy: {key}") from e
                raise
        return cache


def make_storage(settings: Any) -> Storage:
    if settings.storage_backend == "s3":
        missing = [
            name
            for name in ("s3_endpoint_url", "s3_region", "s3_bucket", "s3_access_key_id", "s3_secret_access_key")
            if not getattr(settings, name)
        ]
        if missing:
            raise RuntimeError("STORAGE_BACKEND=s3 nhưng thiếu cấu hình: " + ", ".join(m.upper() for m in missing))
        return S3Storage(
            bucket=settings.s3_bucket,
            cache_dir=settings.cache_dir,
            endpoint_url=settings.s3_endpoint_url,
            region=settings.s3_region,
            access_key_id=settings.s3_access_key_id,
            secret_access_key=settings.s3_secret_access_key,
        )
    return LocalStorage(settings.files_dir)
