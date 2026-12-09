/**
 * Prompt builders. The guiding rule: preserve the student's own design.
 * Anything the source image does not show must be labelled as an AI inference.
 */

function clean(text, max = 600) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function buildSketchTo2dPrompt({ category, notes, colors, fabricName, view }) {
  const lines = [
    "Redraw this fashion design student's garment sketch as a clean, professional 2D fashion technical flat illustration.",
    'Preserve the student\'s design exactly: same garment type, silhouette, proportions, length, neckline, collar, sleeves, cuffs, waistline, hemline, closures, pockets, seams, darts, pleats, gathers, and the placement of any embroidery, prints or motifs that are drawn.',
    'Do not add design elements that are not in the sketch and do not restyle the garment.',
    'Refine only the presentation: confident clean line work, consistent stroke weight, symmetrical where the sketch is symmetrical, visible stitch and seam lines where drawn, flat even colour fills.',
    'Show a single garment laid flat, centred, on a plain off-white background. No model, body, mannequin, hanger, text, labels or watermark.',
  ];
  if (view === 'back') {
    lines.push(
      'Draw the BACK view of this garment. The back is not shown in the source, so infer it conservatively from the front: keep the same silhouette, length and sleeves, and keep it plain wherever the construction is unknown. Do not invent decorative back details.'
    );
  } else {
    lines.push('Draw the FRONT view of this garment.');
  }
  if (category) lines.push(`Garment category: ${clean(category, 80)}.`);
  if (colors) lines.push(`Colours: ${clean(colors, 200)}.`);
  if (fabricName) lines.push(`Render the fabric so it reads as ${clean(fabricName, 80)}.`);
  if (notes) lines.push(`Student's notes about the design: ${clean(notes)}`);
  return lines.join('\n');
}

export function buildImageEditPrompt({ instruction }) {
  return [
    `Edit this garment design image. Apply only this change: "${clean(instruction, 1000)}".`,
    'Keep everything else identical: garment silhouette, proportions, line style, colours, background, framing, view and any details not mentioned in the change.',
    'Return the complete garment as a clean fashion illustration on the same background. No added text or watermark.',
  ].join('\n');
}

export function buildFabricTexturePrompt({ fabricName, notes }) {
  return [
    `Create a seamless, tileable, flat fabric texture of ${clean(fabricName, 80)} based on this reference photograph.`,
    'Match the reference weave or knit structure, yarn scale, colour and surface character.',
    'View straight-on (orthographic, top-down), evenly lit with no shadows, folds, wrinkles, highlights, edges, labels or objects. The texture must tile seamlessly in both directions.',
    notes ? `Notes: ${clean(notes, 300)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Words that describe shape or construction changes. Retexturing cannot do
 * these, so the UI warns the student before submitting.
 */
const GEOMETRY_WORDS = [
  'pleat', 'collar', 'neckline', 'neck', 'sleeve', 'length', 'longer', 'shorter',
  'pocket', 'ruffle', 'flare', 'fitted', 'silhouette', 'shape', 'hem', 'slit',
  'cut', 'add a', 'remove', 'waist', 'hood', 'layer',
];

export function looksLikeGeometryChange(prompt) {
  const text = String(prompt || '').toLowerCase();
  return GEOMETRY_WORDS.some((word) => text.includes(word));
}
