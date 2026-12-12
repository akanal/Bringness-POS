document.addEventListener("click", (event) => {
  const link = event.target.closest("[data-ticket-offers]");
  if (!link) return;
  const offers = link.closest(".ticket-offers-category")?.querySelector(".ticket-theme-offers");
  if (!offers) return;
  event.preventDefault();
  offers.focus({preventScroll: true});
  offers.scrollIntoView({block: "start"});
});
