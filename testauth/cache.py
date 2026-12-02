"""In-memory Django cache backend compatible with Alliance Auth 5's Redis check."""

# Django
from django.core.cache.backends.locmem import LocMemCache


class _StubRedisClient:
    """Minimal no-op Redis client for offline test runs."""

    def ping(self) -> bool:
        return True

    def info(self, *args, **kwargs) -> dict:
        return {"redis_version": "8.0.0"}

    def delete(self, *args, **kwargs):
        return 0

    def incr(self, *args, **kwargs):
        return 0

    def zadd(self, *args, **kwargs):
        return 0

    def zcount(self, *args, **kwargs):
        return 0

    def zrangebyscore(self, *args, **kwargs):
        return []


class _StubClientProxy:
    def __init__(self):
        self._stub = _StubRedisClient()

    def get_client(self, write: bool = True):
        return self._stub


class TestLocMemCache(LocMemCache):
    """LocMemCache that satisfies django_redis.get_redis_connection in tests."""

    def __init__(self, name, params):
        super().__init__(name, params)
        self.client = _StubClientProxy()
