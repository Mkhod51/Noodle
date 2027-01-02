// What a PDF's font is like, from its name and what PDF.js says of it: { name, bold, black, fallbackName }.

export const isBold = ({ name = '', bold, black }) => !!(bold || black) || /bold|black|heavy|demi|(?:^|\+)(?:cmbx|cmssbx|sfbx|ecbx)/i.test(name);

// Letters that are all as wide as each other. Not every font for code says that it is one, and LaTeX's letters for maths say so too.
export const isMono = ({ name = '', fallbackName }) => /mono(?!type)|courier|consol|menlo|typewriter|inconsolata|(?:^|\+)(?:cm|lm|ec|sf|cs)(?:sl|v|i)?tt/i.test(name) || (fallbackName === 'monospace' && !/math|(?:^|\+)(?:cm|lm)(?:mi|sy|ex)/i.test(name));
