// Lets the tests import the site's own browser modules in Node: the page finds
// "three" through its import map; here we point it at the same vendored file.
import { register } from "node:module";
register("./three-resolve.mjs", import.meta.url);
