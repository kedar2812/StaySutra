type Field = "plural" | "group" | "description" | "icon";

const stays = (n: number) => (n === 1 ? "stay" : "stays");
const stories = (n: number) => (n === 1 ? "story" : "stories");

/** The lists the forms and filters choose from. */
export const LIST_KINDS = {
  amenities: { model: "amenity", label: "Amenities", one: "amenity", body: "What a stay has. Guests filter by these.", fields: ["group", "icon"] as Field[], canHide: true, usedBy: stays },
  facilities: { model: "facility", label: "For riders", one: "rider facility", body: "Shown on rider-friendly stays.", fields: ["description", "icon"] as Field[], canHide: true, usedBy: stays },
  experiences: { model: "experience", label: "Things to do", one: "thing to do", body: "What guests can do at or near a stay.", fields: ["description", "icon"] as Field[], canHide: true, usedBy: stays },
  types: { model: "category", label: "Kinds of stay", one: "kind of stay", body: "Villa, farmhouse and so on. Each is a filter on the website.", fields: ["plural", "description", "icon"] as Field[], canHide: true, usedBy: stays },
  topics: { model: "storyCategory", label: "Story topics", one: "story topic", body: "How stories are sorted. A topic shows on the website once a story uses it.", fields: [] as Field[], canHide: false, usedBy: stories },
} as const;

export type ListKind = keyof typeof LIST_KINDS;
