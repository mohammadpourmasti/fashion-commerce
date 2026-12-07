/**
 * English dictionary. This file defines the dictionary shape; every other
 * locale must satisfy `Dictionary`, so missing keys fail typecheck.
 */
const en = {
  meta: {
    title: "AVENOOR",
    description: "Considered clothing and accessories for women and children.",
  },
  brand: {
    name: "AVENOOR",
    tagline: "Considered wardrobe",
    wordmark: "AVENOOR",
    slogan: "A Brighter Expression of Style",
    wordmarkLocal: "آونور",
  },
  nav: {
    label: "Primary",
    women: "Women",
    children: "Children",
    accessories: "Accessories",
    underwear: "Underwear",
    languageSwitch: "Language",
    breadcrumb: "Breadcrumb",
    home: "Home",
    search: "Search",
    account: "Account",
    bag: "Bag",
    menu: "Menu",
    closeMenu: "Close menu",
    about: "About us",
    wishlist: "Wishlist",
    skip: "Skip to content",
  },
  campaign: {
    placeholder: "Campaign image placeholder",
  },
  home: {
    hero: {
      label: "Featured campaigns",
      slide: "Slide",
      of: "of",
      previous: "Previous slide",
      next: "Next slide",
      pause: "Pause slideshow",
      play: "Play slideshow",
      one: {
        eyebrow: "Timeless Elegance",
        title: "Beauty that lasts…",
        lead: "My style, my choice",
        cta: "Explore the new collection",
        alt: "Autumn–Winter campaign image",
      },
      two: {
        eyebrow: "Children",
        title: "Soft, durable, made for growing years.",
        lead: "Clothing that moves with them and lasts beyond one season.",
        cta: "Explore children",
        alt: "Children campaign image",
      },
      three: {
        eyebrow: "Accessories",
        title: "The finishing detail.",
        lead: "Leather goods, scarves and the small things that complete a look.",
        cta: "Explore accessories",
        alt: "Accessories campaign image",
      },
    },
    categories: {
      women: "Tailoring, knitwear and evening pieces.",
      children: "Soft, durable clothing for growing years.",
      accessories: "Leather goods, scarves and finishing details.",
      underwear: "Essentials in natural fibres.",
    },
    collections: {
      label: "Main collections",
      cta: "View collection",
      women: { title: "Women Collection", body: "For women with a distinct point of view" },
      children: { title: "Kids Collection", body: "A joyful world for your children" },
    },
    benefits: {
      label: "Why shop with us",
      support: { title: "24/7 support", body: "Always by your side" },
      payment: { title: "Secure payment", body: "Safe and reliable" },
      shipping: { title: "Fast shipping", body: "Across the country" },
      packaging: { title: "Luxury packaging", body: "Wrapped with love" },
    },
    bestsellers: {
      title: "Best sellers",
      note: "Products will appear here once the catalogue opens.",
      soon: "Coming soon",
      blazer: "Blazer",
      dress: "Dress",
      bag: "Handbag",
      knit: "Knit top",
      trousers: "Trousers",
    },
    complete: {
      eyebrow: "Complete the look",
      title: "Accessories & underwear",
      cta: "View collection",
      accessories: { title: "Accessories", body: "Bags, scarves and fine details that finish your look." },
      underwear: { title: "Underwear", body: "Comfort and refinement, close to the skin." },
    },
    assistant: {
      title: "Smart style assistant",
      question: "How can I help you?",
      open: "Open the style assistant",
      close: "Close the style assistant",
      ask: "Start a conversation",
      soon: "The style assistant is coming soon.",
    },
    story: {
      eyebrow: "The house",
      title: "Restraint is the luxury.",
      body: "We design for people who choose carefully. Fewer pieces, better cloth, and proportions that stay right for years rather than weeks.",
      bodyMore: "Every collection is built around texture and fit, then edited until only what is necessary remains.",
      pointOne: "Natural fibres first",
      pointTwo: "Cut for proportion",
      pointThree: "Made to be kept",
      alt: "Brand campaign image",
    },
    experience: {
      eyebrow: "In store & online",
      title: "One house, two ways to visit.",
      stylist: {
        title: "Personal styling",
        body: "Guidance from our stylists on building a wardrobe that suits you.",
      },
      boutique: {
        title: "Boutique & online",
        body: "The same house in the boutique and on screen, designed to feel like one.",
      },
      care: {
        title: "Care & alterations",
        body: "Tailoring and aftercare for the pieces we make.",
      },
    },
    closing: {
      title: "Begin with a room.",
      body: "Choose a collection to see how the house is arranged.",
      cta: "Explore women",
    },
  },
  categoryPage: {
    eyebrow: "Collection",
    emptyTitle: "This collection is being prepared.",
    emptyBody: "Pieces will appear here once they are published. Nothing is on sale yet.",
    back: "Back to the house",
    others: "Other collections",
    productsTitle: "The collection",
    unavailableTitle: "This collection can't be shown right now.",
    unavailableBody: "Please try again in a little while.",
    colors: "Available colours",
    imagePending: "Photograph to come",
    previous: "Previous",
    next: "Next",
    page: "Page",
    pageOf: "of",
    pagination: "Pages",
  },
  shop: {
    sizeGuideHow: "How to measure",
    moreColor: "more colour",
    moreColors: "more colours",
    gridLarge: "Large grid",
    gridSmall: "Compact grid",
    view: "View",
    previousView: "Previous view",
    nextView: "Next view",
    highlights: "Details",
    materialLabel: "Material",
    styleLabel: "Styles",
    careTitle: "Care",
    deliveryTitle: "Delivery",
    returnsTitle: "Returns",
    deliveryNote: "Delivery options and costs will be announced.",
    returnsNote: "The returns policy will be announced.",
    faqTitle: "Frequently asked questions",
    faq: [
      { q: "Can I place an order now?", a: "Not yet. This is a sample shop; payment and ordering are not switched on." },
      { q: "Where is my bag saved?", a: "For now, only in this browser; it will not appear on another device." },
      { q: "When will product photos appear?", a: "Photographs will be added in the next stage." },
    ],
    demoNote: "Sample shop: product names and prices are for testing, and no order is placed.",
    filters: "Filter and sort",
    all: "All",
    type: "Type",
    color: "Colour",
    size: "Size",
    model: "Style",
    sort: "Sort by",
    sortNewest: "Newest",
    sortPriceAsc: "Price: low to high",
    sortPriceDesc: "Price: high to low",
    results: "items",
    noResults: "Nothing matches these filters.",
    clear: "Clear filters",
    imageSoon: "Photograph to come",
    oneSize: "One size",
    quantity: "Quantity",
    increase: "Increase quantity",
    decrease: "Decrease quantity",
    addToBag: "Add to bag",
    chooseSize: "Please choose a size first.",
    added: "Added to your bag.",
    addedPartly: "Only {added} added to your bag. The limit is {limit} of each choice.",
    bagLineFull: "Nothing was added. Your bag already has the limit of {limit} for this choice.",
    viewBag: "View bag",
    save: "Add to wishlist",
    unsave: "Remove from wishlist",
    description: "Description",
    care: "Follow the care label. Wash gently and dry away from direct sun.",
    sizeGuide: "Size guide",
    sizeGuideSoon: "Measurements for each size will be added with the real products.",
    similar: "You may also like",
    bagTitle: "Your bag",
    remove: "Remove",
    subtotal: "Subtotal",
    shippingNote: "Delivery cost is not calculated yet.",
    checkout: "Checkout",
    checkoutSoon: "The next step is a sample; payment and ordering are not open yet.",
    continue: "Continue shopping",
    loading: "Loading…",
  },
  checkout: {
    title: "Checkout",
    notice: "This is a sample step: nothing you type is stored or sent, no money is taken and no order is placed. You do not need to enter real details.",
    recipient: "Recipient",
    delivery: "Delivery",
    payment: "Payment",
    paymentOff: "No payment gateway is connected yet.",
    fields: {
      name: "Full name",
      mobile: "Mobile number",
      province: "Province",
      city: "City",
      address: "Full address",
      postalCode: "Postal code",
    },
    errorRequired: "Fill in this field.",
    errorMobile: "Enter an Iranian mobile number, such as 09121234567.",
    errorPostalCode: "The postal code has 10 digits.",
    summary: "Order summary",
    editBag: "Edit bag",
    finish: "Finish sample order",
    doneTitle: "All steps completed",
    doneBody: "This was a sample order. No order was placed, no money was taken, and the details you entered were not stored or sent.",
    backHome: "Back to home",
  },
  info: {
    navLabel: "Customer care",
    draftNote: "This page is a draft and must be completed and approved before launch.",
    pages: {
      contact: {
        title: "Contact us",
        intro: "The shop's contact details will appear here.",
        sections: [
          {
            heading: "Phone",
            lines: [
              "Not decided yet.",
            ],
          },
          {
            heading: "Email",
            lines: [
              "Not decided yet.",
            ],
          },
          {
            heading: "Address",
            lines: [
              "Not decided yet.",
            ],
          },
          {
            heading: "Opening hours",
            lines: [
              "Not decided yet.",
            ],
          },
        ],
      },
      faq: {
        title: "Frequently asked questions",
        intro: "Answers describe the sample shop as it is now.",
        sections: [
          {
            heading: "Can I place an order?",
            lines: [
              "Not yet. You can try the shopping steps, but no order is placed.",
            ],
          },
          {
            heading: "How do I pay?",
            lines: [
              "No payment gateway is connected yet.",
            ],
          },
          {
            heading: "Where are my bag and wishlist saved?",
            lines: [
              "Only in this browser. They will not appear on another device.",
            ],
          },
          {
            heading: "Do I need an account?",
            lines: [
              "Sign-in and accounts are not open yet.",
            ],
          },
        ],
      },
      "shipping-returns": {
        title: "Shipping and returns",
        intro: "These terms must be decided before selling starts.",
        sections: [
          {
            heading: "Delivery methods",
            lines: [
              "Not decided yet.",
            ],
          },
          {
            heading: "Delivery cost and time",
            lines: [
              "Not decided yet.",
            ],
          },
          {
            heading: "Returns window and conditions",
            lines: [
              "Not decided yet.",
            ],
          },
          {
            heading: "Refunds",
            lines: [
              "Not decided yet.",
            ],
          },
        ],
      },
      "size-guide": {
        title: "Size guide",
        intro: "Use a soft tape over light clothing, without pulling it tight.",
        sections: [
          {
            heading: "Women",
            lines: [
              "Bust: around the fullest part of the chest.",
              "Waist: around the narrowest part of the waist.",
              "Hips: around the widest part of the hips.",
            ],
          },
          {
            heading: "Underwear",
            lines: [
              "Underbust: directly under the bust, tape level and snug.",
              "Bust: around the fullest part of the chest.",
            ],
          },
          {
            heading: "Children",
            lines: [
              "Measure height without shoes, standing against a wall.",
              "Age is only a rough guide.",
            ],
          },
          {
            heading: "Shoes",
            lines: [
              "Measure the foot from the heel to the longest toe.",
            ],
          },
          {
            heading: "Size chart",
            lines: [
              "Measurements for each size will arrive with the real products.",
            ],
          },
        ],
      },
      privacy: {
        title: "Privacy",
        intro: "What the sample shop keeps at the moment:",
        sections: [
          {
            heading: "Language choice",
            lines: [
              "In a cookie in your browser, for up to one year.",
            ],
          },
          {
            heading: "Bag and wishlist",
            lines: [
              "Only in this browser's storage. Clearing browser data removes them.",
            ],
          },
          {
            heading: "Checkout form",
            lines: [
              "What you type is not stored or sent.",
            ],
          },
          {
            heading: "Search",
            lines: [
              "Your search words are part of the page address and are sent to the server to show results.",
            ],
          },
        ],
      },
      terms: {
        title: "Terms and conditions",
        intro: "Terms of sale have not been written yet.",
        sections: [
          {
            heading: "Current status",
            lines: [
              "Product names and prices are for testing and nothing can be bought.",
            ],
          },
        ],
      },
    },
  },
  cart: {
    title: "Your bag",
    emptyTitle: "Your bag is empty.",
    emptyBody: "Ordering is not open yet, so nothing can be added or bought at this stage.",
    cta: "Continue exploring",
  },
  account: {
    title: "Account",
    emptyTitle: "Sign-in is not open yet.",
    emptyBody: "Accounts, orders and saved pieces will live here once the shop opens.",
    cta: "Back to the house",
  },
  wishlist: {
    title: "Wishlist",
    emptyTitle: "Your wishlist is empty.",
    emptyBody: "Saving pieces is not available yet. It will open together with the shop.",
    cta: "Back to the house",
  },
  search: {
    prompt: "Type a product name, a kind of clothing or a colour.",
    empty: "No results for",
    title: "Search",
    placeholder: "Search the house",
    submit: "Search",
    note: "Search turns on when the catalogue goes live. For now, browse the four collections.",
    close: "Close search",
  },
  footer: {
    blurb: "Considered clothing and accessories for women and children.",
    shopTitle: "Collections",
    accountTitle: "Your visit",
    houseTitle: "The house",
    ourStory: "Our approach",
    experience: "In store & online",
    languageTitle: "Language",
    rights: "All rights reserved.",
    note: "Preview — the catalogue is not live yet.",
  },
  errors: {
    notFoundCode: "404",
    notFoundTitle: "This page could not be found.",
    notFoundBody: "The piece you are looking for may have moved or is no longer available.",
    backHome: "Return to the homepage",
    errorTitle: "Something went wrong.",
    errorBody: "We could not load this page. Please try again in a moment.",
    retry: "Try again",
    reference: "Reference",
  },
  admin: {
    title: "Command Center",
    loading: "Loading…",
    needsJavaScript: "The Command Center needs JavaScript. Turn it on in your browser, then reload the page.",
    navLabel: "Command Center sections",
    menu: "Menu",
    comingLater: "Coming later",
    signedInAs: "Signed in as",
    signOut: "Sign out",
    signingOut: "Signing out…",
    signOutFailed: "Sign-out did not work. You are still signed in. Please try again.",
    backToStore: "Back to the store",
    backToOverview: "Back to the overview",
    login: {
      title: "Staff sign-in",
      intro: "Use your staff account to open the Command Center.",
      email: "Email",
      password: "Password",
      submit: "Sign in",
      submitting: "Signing in…",
      invalidInput: "Enter your email and password.",
      invalidCredentials: "The email or password is not correct.",
      throttledSeconds: "Too many attempts. Try again in {count} seconds.",
      throttledMinutes: "Too many attempts. Try again in about {count} minutes.",
      refused: "This request could not be verified. Reload the page and try again.",
      unavailable: "Sign-in is not available right now. Please try again in a moment.",
    },
    overview: {
      title: "Overview",
      intro: "These are the sections your role can open. Their tools will be added in later stages.",
    },
    sections: {
      products: "Products",
      taxonomy: "Categories and attributes",
      media: "Images and media",
      staff: "Staff and roles",
      audit: "Activity log",
    },
    sectionHints: {
      products: "Product details, variants and publishing.",
      taxonomy: "The structure shoppers browse and filter by.",
      media: "Photography for products and editorial pages.",
      staff: "Who works here and what each role may do.",
      audit: "A record of important actions.",
    },
    samples: {
      title: "Sample products",
      badge: "Sample",
      note: "These are the store's made-up sample products, shown to try the design. They are not your catalogue, nothing here can be edited, and the live site does not show them.",
      colors: "Colours",
      sizes: "Sizes",
    },
    pending: {
      title: "This section has not been built yet.",
      body: "Your role can open it, and its tools will be added in a later stage.",
    },
    denied: {
      title: "You do not have access to this section.",
      body: "If you need it for your work, ask the store owner to update your role.",
    },
    noAccess: {
      title: "Your account has no access to the Command Center.",
      body: "Your role does not include any section of the Command Center, or you have no role yet. Ask the store owner to update your access.",
    },
    unavailable: {
      title: "The Command Center is not available right now.",
      body: "We could not check your access, so nothing is shown. Please try again in a moment.",
    },
    notFound: {
      title: "This section does not exist.",
      body: "The address may be wrong, or the section may have moved.",
    },
  },
};

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Dictionary = Widen<typeof en>;

export default en;
