import { websiteLink } from "@/lib/preview";

export default function MDXExample({ name }: { name: string }) {
  return <a href={websiteLink(`/examples/${name}`)}>Open the live example</a>;
}
