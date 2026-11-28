import { CollectionView, collectionMetadata } from "../_components/category-view";

export const generateMetadata = () => collectionMetadata("underwear");

export default function Page(props: PageProps<"/[locale]/underwear">) {
  return <CollectionView slug="underwear" searchParams={props.searchParams} />;
}
