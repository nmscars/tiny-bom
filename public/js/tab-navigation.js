export function nextTabIndex(currentIndex, key, count) {
  if (!Number.isInteger(currentIndex) || !Number.isInteger(count) || count < 1) return -1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowRight") return (currentIndex + 1 + count) % count;
  if (key === "ArrowLeft") return (currentIndex - 1 + count) % count;
  return currentIndex;
}
