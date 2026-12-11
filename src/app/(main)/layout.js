import Header from "@/components/Header";
import SideBar from "@/components/SideBar";
import Footer from "@/components/Footer";

export default function MainLayout ({ children }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header/>
      {/* overflow-x-clip, not overflow-hidden: hidden would make this row a scroll container,
          which stops the sidebar from staying in place (position: sticky). */}
      <div className="flex flex-1 overflow-x-clip">
        <SideBar/>
        <div className="flex-1 min-w-0 overflow-auto overflow-x-hidden bg-primary p-4 lg:p-8 rounded-tl-xl">
          <main className="min-w-0">{children}</main>
          <Footer/>
        </div>
      </div>
    </div>
  )
}