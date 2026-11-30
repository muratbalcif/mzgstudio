import { categoryPage } from "../../../lib/catalog-page";

const route = categoryPage("web");
export const generateMetadata = route.generateMetadata;
export default route.Page;
