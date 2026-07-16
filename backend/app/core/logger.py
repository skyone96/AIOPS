import logging
import sys

# Configure basic logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    stream=sys.stdout
)

def get_logger(name: str) -> logging.Logger:
    """Return a standard logger."""
    return logging.getLogger(name)
