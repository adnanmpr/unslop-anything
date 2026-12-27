import Banner from '../components/Banner'
import { mainNav } from '../lib/nav'

export default function Missing() {
  return (
    <>
      <Banner title="This page isn’t here." lead="The address is old, or has a typo in it." />
      <div className="wrap py-14">
        <p className="mb-2 text-lg font-semibold">These are:</p>
        <ul className="flex flex-wrap gap-x-8 text-lg">
          {[{ title: 'Home', path: '/' }, ...mainNav].map(({ title, path }) => <li key={path}><a href={path} className="link tap">{title}</a></li>)}
        </ul>
      </div>
    </>
  )
}
