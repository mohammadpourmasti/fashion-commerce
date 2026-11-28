import { CollectionView, collectionMetadata } from "../_components/category-view";

export const generateMetadata = () => collectionMetadata("women");

export default function Page(props: PageProps<"/[locale]/women">) {
  return <CollectionView slug="women" searchParams={props.searchParams} />;
}
