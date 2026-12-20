import './studio.css'
export const metadata = {
  title: 'Flash Clip Studio',
  description: 'Trim, reframe and caption video on your device.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
