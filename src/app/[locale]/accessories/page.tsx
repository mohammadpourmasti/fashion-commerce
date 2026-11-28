import { CollectionView, collectionMetadata } from "../_components/category-view";

export const generateMetadata = () => collectionMetadata("accessories");

export default function Page(props: PageProps<"/[locale]/accessories">) {
  return <CollectionView slug="accessories" searchParams={props.searchParams} />;
}
