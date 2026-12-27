export default function Banner({ title, lead, className = '' }: { title: string; lead: string; className?: string }) {
  return (
    <section className={`painting ${className}`}>
      <div className="wrap py-14 sm:py-20">
        <h1 className="display">{title}</h1>
        <p className="mt-5 max-w-[38rem] text-lg font-medium text-balance sm:text-xl">{lead}</p>
      </div>
    </section>
  )
}
