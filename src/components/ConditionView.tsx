import Link from 'next/link'
import { AlertTriangle, MapPin, Stethoscope, Building2, ArrowRight } from 'lucide-react'
import VetCardList from '@/components/VetCardList'
import { CONDITIONS, provinceSlug, type Condition } from '@/lib/conditions'
import { filterVets, provincesWithVets, type PublicVetCard } from '@/lib/publicVets'

export default function ConditionView({
  condition, vets, province,
}: { condition: Condition; vets: PublicVetCard[]; province?: string | null }) {
  const matched = filterVets(vets, condition.focus, province)
  const provinces = provincesWithVets(vets, condition.focus)
  const vetsHref = `/vets?s=${condition.focus}${province ? `&p=${encodeURIComponent(province)}` : ''}`
  const clinicsHref = `/clinics?s=${condition.focus}${province ? `&p=${encodeURIComponent(province)}` : ''}`

  return (
    <article className="max-w-2xl mx-auto space-y-6">
      <nav className="text-xs text-gray-400">
        <Link href="/conditions" className="hover:underline">อาการที่ฝังเข็ม / กายภาพช่วยได้</Link>
        {province && (
          <> · <Link href={`/conditions/${condition.slug}`} className="hover:underline">{condition.short}</Link></>
        )}
      </nav>

      <header>
        <h1 className="text-2xl font-bold leading-snug">
          {province ? `${condition.short} — หาหมอฝังเข็มและกายภาพ ${province}` : condition.name}
        </h1>
        <p className="text-gray-600 dark:text-gray-300 text-sm leading-relaxed mt-3">{condition.intro}</p>
      </header>

      <section className="card">
        <h2 className="font-semibold mb-2">อาการที่พบได้</h2>
        <ul className="list-disc pl-5 space-y-1 text-sm text-gray-700 dark:text-gray-300">
          {condition.signs.map(s => <li key={s}>{s}</li>)}
        </ul>
      </section>

      <section className="card border border-red-100 bg-red-50 dark:bg-red-950/30 dark:border-red-900">
        <h2 className="font-semibold mb-2 flex items-center gap-2 text-red-700 dark:text-red-300">
          <AlertTriangle className="w-4 h-4" /> พบสัตวแพทย์ทันที ถ้ามีอาการเหล่านี้
        </h2>
        <ul className="list-disc pl-5 space-y-1 text-sm text-red-700 dark:text-red-300">
          {condition.urgent.map(s => <li key={s}>{s}</li>)}
        </ul>
        <p className="text-xs text-red-600 dark:text-red-400 mt-2">
          กรณีนี้ควรไปโรงพยาบาลสัตว์ที่ใกล้ที่สุดก่อน ฝังเข็มและกายภาพเป็นการรักษาร่วม ไม่ได้ใช้แทนการรักษาฉุกเฉิน
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold text-lg">ฝังเข็มและกายภาพช่วยอย่างไร</h2>
        {condition.howHelps.map(h => (
          <div key={h.title} className="card">
            <p className="font-medium text-primary-700 dark:text-primary-300">{h.title}</p>
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed mt-1">{h.body}</p>
          </div>
        ))}
      </section>

      <section className="space-y-3" id="vets">
        <h2 className="font-semibold text-lg flex items-center gap-2">
          <Stethoscope className="w-5 h-5 text-primary-500" />
          {province ? `หมอฝังเข็ม / กายภาพ ใน${province}` : 'หมอฝังเข็ม / กายภาพ ที่ลงทะเบียนกับเรา'}
          <span className="text-sm font-normal text-gray-400">{matched.length} คน</span>
        </h2>

        {provinces.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <MapPin className="w-4 h-4 text-gray-400 mt-1.5" />
            <Link href={`/conditions/${condition.slug}`}
              className={`text-sm px-3 py-1 rounded-full border ${!province ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-primary-400'}`}>
              ทุกจังหวัด
            </Link>
            {provinces.map(p => (
              <Link key={p.province} href={`/conditions/${condition.slug}/${provinceSlug(p.province)}`}
                className={`text-sm px-3 py-1 rounded-full border ${province === p.province ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-primary-400'}`}>
                {p.province} <span className="opacity-60">{p.count}</span>
              </Link>
            ))}
          </div>
        )}

        {matched.length > 0 ? (
          <VetCardList vets={matched} />
        ) : (
          <div className="card text-center text-sm text-gray-500 py-8">
            ยังไม่มีหมอฝังเข็ม / กายภาพ{province ? `ใน${province}` : ''}ที่ลงทะเบียนกับเรา
            <div className="mt-2">
              <Link href={`/conditions/${condition.slug}`} className="text-primary-600 hover:underline">ดูหมอทุกจังหวัด</Link>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-4 text-sm">
          <Link href={vetsHref} className="inline-flex items-center gap-1 text-primary-600 hover:underline">
            ค้นหาหมอแบบละเอียด <ArrowRight className="w-4 h-4" />
          </Link>
          <Link href={clinicsHref} className="inline-flex items-center gap-1 text-primary-600 hover:underline">
            <Building2 className="w-4 h-4" /> คลินิกที่มีบริการ
          </Link>
        </div>
      </section>

      <section className="border-t border-gray-100 dark:border-gray-800 pt-4">
        <h2 className="text-sm font-semibold text-gray-500 mb-2">อาการอื่น ๆ</h2>
        <div className="flex flex-wrap gap-2">
          {CONDITIONS.filter(c => c.slug !== condition.slug).map(c => (
            <Link key={c.slug} href={`/conditions/${c.slug}${province ? `/${provinceSlug(province)}` : ''}`}
              className="text-sm px-3 py-1 rounded-full bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-primary-600">
              {c.short}
            </Link>
          ))}
        </div>
      </section>

      <p className="text-xs text-gray-400 leading-relaxed">
        ข้อมูลในหน้านี้เป็นความรู้ทั่วไป ไม่ใช่การวินิจฉัยหรือแผนการรักษา อาการของสัตว์แต่ละตัวต่างกัน
        ควรให้สัตวแพทย์ตรวจและวางแผนการรักษาร่วมกันเสมอ
      </p>
    </article>
  )
}
