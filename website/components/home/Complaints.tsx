import data from 'virtual:site-data'

const shown = data.complaints.filter((complaint) => complaint.home)
const most = Math.max(...shown.flatMap(({ apple, play }) => [apple, play]))

const Store = ({ store }: { store: 'apple' | 'play' }) => (
  <span className="whitespace-nowrap"><span className={`key ${store}`} />{store === 'apple' ? 'App Store' : 'Google Play'}</span>
)

const Bar = ({ value, store }: { value: number; store: 'apple' | 'play' }) => (
  <td role="cell">
    <span className="bar-row">
      <span className={`bar ${store}`} style={{ '--share': value / most } as React.CSSProperties} />
      <span className="tabular-nums">{value}%</span>
    </span>
  </td>
)

export default function Complaints() {
  return (
    <table role="table" className="complaints">
      <caption>
        Share of 1,200 low-rated reviews that mention it. One review can mention several.
        <span aria-hidden className="legend"><Store store="apple" /><Store store="play" /></span>
      </caption>
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" scope="col"><span className="sr-only">Complaint</span></th>
          <th role="columnheader" scope="col"><Store store="apple" /></th>
          <th role="columnheader" scope="col"><Store store="play" /></th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {shown.map(({ id, name, more, apple, play }) => (
          <tr key={id} role="row">
            <th role="rowheader" scope="row">
              <span className="block font-semibold">{name}<span className="sr-only">.</span></span>{' '}
              <span className="text-sm font-normal text-muted">{more}</span>
            </th>
            <Bar value={apple} store="apple" />
            <Bar value={play} store="play" />
          </tr>
        ))}
      </tbody>
    </table>
  )
}
