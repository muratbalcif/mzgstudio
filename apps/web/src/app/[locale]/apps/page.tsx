import { categoryPage } from "../../../lib/catalog-page";

const route = categoryPage("apps");
export const generateMetadata = route.generateMetadata;
export default route.Page;
