import { dispatch } from "./dispatch.ts";
Deno.serve((request) => dispatch(request));
