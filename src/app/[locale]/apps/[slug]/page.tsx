import { detailPage } from "../../../../lib/catalog-page";

const route = detailPage("apps");
export const generateMetadata = route.generateMetadata;
export const generateStaticParams = route.generateStaticParams;
export default route.Page;
