require("@testing-library/jest-dom");

// react-router 7 usa TextEncoder/TextDecoder al cargarse y jsdom no los incluye.
const { TextEncoder, TextDecoder } = require("util");
if (!global.TextEncoder) global.TextEncoder = TextEncoder;
if (!global.TextDecoder) global.TextDecoder = TextDecoder;
