import { board } from "./board";
import { dashboard } from "./dashboard";
import { themeMenu } from "./ui";

themeMenu();
const id = location.pathname.split("/")[2];
if (id) board(id);
else dashboard();
