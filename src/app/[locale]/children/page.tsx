import { CollectionView, collectionMetadata } from "../_components/category-view";

export const generateMetadata = () => collectionMetadata("children");

export default function Page(props: PageProps<"/[locale]/children">) {
  return <CollectionView slug="children" searchParams={props.searchParams} />;
}
