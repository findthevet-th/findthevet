import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { Toaster } from 'react-hot-toast'
import ThemeProvider from '@/components/ThemeProvider'
import { LanguageProvider } from '@/contexts/LanguageContext'
import FeedbackButton from '@/components/FeedbackButton'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  metadataBase: new URL('https://www.findthevet.com'),
  title: 'FindTheVet — หาหมอฝังเข็มและกายภาพบำบัดสัตว์',
  description: 'รวมสัตวแพทย์ฝังเข็มและกายภาพบำบัดสำหรับสุนัขและแมว ดูจังหวัดที่ออกตรวจ ใบอนุญาต และช่องทางติดต่อหมอได้เลย',
  openGraph: { siteName: 'FindTheVet', locale: 'th_TH', type: 'website' },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <body className={inter.className}>
        <ThemeProvider>
          <LanguageProvider>
            {children}
            <FeedbackButton />
            <Toaster position="top-center" toastOptions={{ duration: 3000 }} />
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
