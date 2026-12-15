// Shop settings. productId/checkoutUrl stay empty until his Gumroad product exists: the panel then shows no Pro offer
// and imports up to freeElementLimit elements.
export const CONFIG = {
  freeElementLimit: 150,
  gumroad: { productId: '', checkoutUrl: '', maxActivations: 5 },
};

// "Add to Miro" link on the landing page: the installation URL from the app settings ("Share app" section).
// Leave "#install-soon" until he sends it; the page then says the link is coming.
export const INSTALL_URL = '#install-soon';
