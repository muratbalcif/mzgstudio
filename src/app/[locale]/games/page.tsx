import { categoryPage } from "../../../lib/catalog-page";

const route = categoryPage("games");
export const generateMetadata = route.generateMetadata;
export default route.Page;
