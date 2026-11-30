import { detailPage } from "../../../../lib/catalog-page";

const route = detailPage("games");
export const generateMetadata = route.generateMetadata;
export const generateStaticParams = route.generateStaticParams;
export default route.Page;
