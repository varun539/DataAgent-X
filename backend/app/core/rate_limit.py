from slowapi import Limiter
from slowapi.util import get_remote_address

# Shared limiter for the entire API.
# Default protection applies to routes without a more specific limit.
limiter = Limiter(
    key_func=get_remote_address,
    default_limits=["120/minute"],
)
