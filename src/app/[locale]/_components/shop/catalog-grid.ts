/**
 * Edge-to-edge grid shared by similar products and the wishlist. Kept out of the client modules:
 * a Server Component importing a string from a "use client" file gets a reference, not the string.
 */
export const catalogGrid = "grid grid-cols-2 gap-x-px gap-y-8 md:grid-cols-3 lg:grid-cols-4";
