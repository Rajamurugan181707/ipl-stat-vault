export function resetScroll() {
  const wrapper = document.querySelector('.main-content');
  if (wrapper) wrapper.scrollTop = 0;
}
