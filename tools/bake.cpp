// AFTERLIGHT | Offline irradiance baker. No third-party libraries.
// g++ -std=c++17 -O3 -fopenmp tools/bake.cpp -o /tmp/bake && /tmp/bake
// Run from the project root. Optional arguments: surface samples, bounce limit.
// Without OpenMP the same deterministic bake runs single threaded.
//
// RGB is linear irradiance/pi (unit-albedo outgoing diffuse radiance).
// Each field uses cell-centred texels, u fastest, no image-space Y inversion.
// At a light probe, a uniform sphere replaces the surface's cosine hemisphere:
// mean incoming radiance is irradiance/pi averaged over all receiver normals.
// The analytic solar disc is sampled ONLY at secondary surfaces so that direct
// illumination and cast sun shadows can be evaluated by the real-time renderer.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

namespace {
constexpr double pi = 3.14159265358979323846, eps = 1e-5, inf = 1e30;
struct V {
    double x=0, y=0, z=0;
    double operator[](int i) const { return i==0 ? x : i==1 ? y : z; }
    V operator+(V a) const { return {x+a.x,y+a.y,z+a.z}; }
    V operator-(V a) const { return {x-a.x,y-a.y,z-a.z}; }
    V operator*(V a) const { return {x*a.x,y*a.y,z*a.z}; }
    V operator*(double a) const { return {x*a,y*a,z*a}; }
    double dot(V a) const { return x*a.x+y*a.y+z*a.z; }
    V unit() const { return *this * (1/std::sqrt(dot(*this))); }
};
constexpr V X{1,0,0}, Y{0,1,0}, Z{0,0,1};
constexpr V axis[] = {X,Y,Z};
struct RNG {
    uint32_t state;
    double next(){
        state ^= state << 13; state ^= state >> 17; state ^= state << 5;
        return (double(state)+.5) * 0x1p-32;
    }
};
double radicalInverse(uint32_t i){
    i = (i >> 16) | (i << 16);
    i = ((i & 0x55555555u) << 1) | ((i >> 1) & 0x55555555u);
    i = ((i & 0x33333333u) << 2) | ((i >> 2) & 0x33333333u);
    i = ((i & 0x0f0f0f0fu) << 4) | ((i >> 4) & 0x0f0f0f0fu);
    i = ((i & 0x00ff00ffu) << 8) | ((i >> 8) & 0x00ff00ffu);
    return (double(i)+.5) * 0x1p-32;
}
double wrap(double x){ return x - std::floor(x); }
V sampleDirection(V n, double u, double v, bool sphere=false){
    const double off = sphere ? 2*u-1 : std::sqrt(1-u);
    const double r = std::sqrt(std::max(0.,1-off*off));
    const double a = r*std::cos(2*pi*v), b = r*std::sin(2*pi*v);
    // All surface normals are axis aligned.
    if (n.x) return {off*n.x,a,b};
    if (n.z) return {a,b,off*n.z};
    return {a,off*n.y,b};
}
struct Box { V lo, hi, albedo; };
constexpr V concrete{.36,.337,.308}, plaster{.55,.512,.45},
            ceiling{.437,.431,.412}, floorColor{.29,.263,.239},
            partition{.415,.357,.311}, iron{.105,.087,.072};
constexpr V roomLo{-7,0,-10}, roomHi{7,5.5,9};
std::vector<Box> solids;
void construct(){
    // Same structural shell, piers, dividers and lintels as the playable room.
    for (double x : {-3.35,3.35}) {
        for(double z : {-3.3,3.}) solids.push_back({{x-.24,0,z-.24},{x+.24,5.5,z+.24},concrete});
        solids.push_back({{x-.22,5.15,-10},{x+.22,5.5,9},concrete});
    }
    for(double z : {-3.3,3.}){
        solids.push_back({{-7,0,z-.10},{-4.9,2.3,z+.10},partition});
        solids.push_back({{5,0,z-.10},{7,2.3,z+.10},partition});
        solids.push_back({{-7,5,z-.22},{7,5.5,z+.22},concrete});
    }
}
bool inside(V p){
    for(const Box& b : solids)
        if(p.x>b.lo.x && p.x<b.hi.x && p.y>b.lo.y && p.y<b.hi.y && p.z>b.lo.z && p.z<b.hi.z) return true;
    return false;
}
enum class Escape { none, sky, hall };
struct Hit { V p,n,color; Escape exit=Escape::none; };
bool within(double x,double lo,double hi){ return x>lo && x<hi; }
bool panes(double u,double y,double left,double right,double bottom, V& material){
    if(!within(u,left,right) || !within(y,bottom,4.8)) return false;
    double q=(u-left)/(right-left)*4.;
    if(std::abs(q-std::round(q))*(right-left)/4. < .0275 ||
       std::abs(y-2.25)<.0275 || std::abs(y-3.8)<.0275){
        material=iron; return false;
    }
    return true;
}
Hit trace(V p, V d){
    // Plane exit of the enclosing box, then nearer slab intersections.
    auto inverse=[](double v){return std::abs(v)<1e-15 ? std::copysign(inf,v) : 1./v;};
    V inv{inverse(d.x),inverse(d.y),inverse(d.z)};
    V bound{d.x>0?7.:-7.,d.y>0?5.5:0.,d.z>0?9.:-10.};
    V t=(bound-p)*inv;
    int ax = t.x<t.y ? 0 : 1;
    if(t.z<t[ax]) ax=2;
    double nearest=t[ax];
    const Box* object=nullptr;
    for(const Box& b : solids){
        const V l=(b.lo-p)*inv, h=(b.hi-p)*inv;
        const double nx=std::min(l.x,h.x),ny=std::min(l.y,h.y),nz=std::min(l.z,h.z);
        const double near=std::max(nx,std::max(ny,nz));
        if(near<=eps*.1 || near>=nearest) continue;
        const double far=std::min(std::max(l.x,h.x),std::min(std::max(l.y,h.y),std::max(l.z,h.z)));
        if(near>far) continue;
        nearest=near;
        ax = near==nx ? 0 : near==ny ? 1 : 2;
        object=&b;
    }
    const V at=p+d*nearest, n=axis[ax]*(d[ax]>0 ? -1 : 1);
    if(object) return {at,n,object->albedo};
    V m=plaster;
    bool sky=false;
    if(ax==1){
        m=d.y>0 ? ceiling : floorColor;
        sky=d.y>0 && within(at.x,-2.65,1.1) && within(at.z,-2.65,-.6);
    } else if(ax==0 && d.x>0){
        sky=panes(at.z,at.y,-2.8,2.5,1.1,m) || panes(at.z,at.y,3.35,8.35,1.1,m);
    } else if(ax==2 && d.z>0){
        sky=panes(at.x,at.y,-6.45,-2.75,.75,m) || panes(at.x,at.y,-2.1,2.1,.75,m)
           || panes(at.x,at.y,2.75,6.45,.75,m);
    } else if(ax==0 && d.x<0 && within(at.z,-6.3,-3.9) && at.y<3.2){
        return {at,n,{},Escape::hall};
    }
    return {at,n,m,sky ? Escape::sky : Escape::none};
}
const V sun=V{9,7,12}.unit(), side=V{12,0,-9}.unit(), up=V{-63,225,-84}.unit();
constexpr V sunIrradiance{4.5,2.55,1.15};
V daylight(V d){
    // Cool zenith, desaturated horizon and warm ground return.
    if(d.y<0) return V{.29,.225,.165} * (.8-.2*d.y);
    return V{.71,.773,.859}*(1.-d.y)+V{.53,.731,1.09}*d.y;
}
V path(V p,V d,RNG& rng,int maxBounces){
    V L{}, weight{1,1,1};
    for(int depth=0;depth<=maxBounces;++depth){
        Hit hit=trace(p,d);
        if(hit.exit==Escape::sky) return L+weight*daylight(d);
        if(hit.exit==Escape::hall) return L+weight*V{.023,.025,.028};
        if(depth==maxBounces) break;
        p=hit.p+hit.n*eps;
        // Lambert's cosine/pi cancels the cosine-weighted hemisphere PDF.
        weight=weight*hit.color;
        if(hit.n.dot(sun)>0){
            double a=2*pi*rng.next(),r=.00465*std::sqrt(rng.next());
            V l=(sun + side*(r*std::cos(a)) + up*(r*std::sin(a))).unit();
            if(trace(p,l).exit==Escape::sky) L=L+weight*sunIrradiance*hit.n.dot(l);
        }
        const double u=rng.next(),v=rng.next();
        d=sampleDirection(hit.n,u,v);
    }
    return L;
}
struct Field { const char* name; int w,h,d; V origin,du,dv,n; };
constexpr Field fields[]={
    {"floor",56,76,1, roomLo,{14,0,0},{0,0,19},Y},
    {"ceiling",56,76,1, {-7,5.5,-10},{14,0,0},{0,0,19},{0,-1,0}},
    {"west",76,22,1,roomLo,{0,0,19},{0,5.5,0},X},
    {"east",76,22,1,{7,0,-10},{0,0,19},{0,5.5,0},{-1,0,0}},
    {"north",56,22,1,roomLo,{14,0,0},{0,5.5,0},Z},
    {"south",56,22,1,{-7,0,9},{14,0,0},{0,5.5,0},{0,0,-1}},
    {"probes",10,4,14,roomLo,{14,0,0},{0,5.5,0},Y}
};
void bake(std::ostream& out, const Field& f,int seed,int spp,int maxBounces){
    const bool probe=f.d>1;
    const int count=f.w*f.h*f.d,samples=probe ? 4*spp : spp;
    std::vector<V> colors(count);
    std::vector<int> valid(count);
    #pragma omp parallel for schedule(dynamic,16)
    for(int i=0;i<count;i++){
        RNG rng{0xab92fc41u ^ (uint32_t(i+count*seed)*2654435761u)};
        if(!rng.state) rng.state=1;
        const double ru=rng.next(),rv=rng.next();
        const int x=i%f.w,y=(i/f.w)%f.h,z=i/(f.w*f.h);
        V accum{};
        int used=0;
        for(int s=0;s<samples;s++){
            // Sub-texel integration reduces stair-stepping at piers and wall edges.
            const double u=(x+(probe ? .5 : rng.next()))/f.w;
            const double v=(y+(probe ? .5 : rng.next()))/f.h;
            V p=f.origin+f.du*u+f.dv*v+(probe ? Z*(19*(z+.5)/f.d) : f.n*eps);
            if(inside(p)) continue;
            V d=sampleDirection(f.n,wrap((s+.5)/samples+ru),wrap(radicalInverse(s)+rv),probe);
            accum=accum+path(p,d,rng,maxBounces);
            ++used;
        }
        valid[i]=used;
        if(used) colors[i]=accum*(1./used);
    }
    // Extrapolate through fully buried texels for hardware bilinear filtering.
    // One mild spatial filter pass also suppresses residual MC noise. Avoid
    // mixing across probe slices or falling back to zero at hidden texels.
    for(int pass=0;pass<6;pass++){
        auto next=colors;
        auto mask=valid;
        for(int i=0;i<count;i++){
            if(valid[i] && (pass>0 || probe)) continue;
            const int x=i%f.w,y=i/f.w%f.h;
            double sum=0;
            V c{};
            for(int yy=std::max(0,y-1);yy<=std::min(y+1,f.h-1);yy++)
            for(int xx=std::max(0,x-1);xx<=std::min(x+1,f.w-1);xx++){
                int j=i+(yy-y)*f.w+xx-x;
                if(!valid[j]) continue;
                double w=(xx==x?2.:1.)*(yy==y?2.:1.);
                if(valid[i]){
                    V delta=colors[i]-colors[j];
                    w /= 1 + 50*delta.dot(delta);
                }
                c=c+colors[j]*w;
                sum+=w;
            }
            if(sum>0){next[i]=c*(1./sum);mask[i]=1;}
        }
        colors.swap(next);valid.swap(mask);
    }
    out<<",\n\"" << f.name << "\":{\"w\":" << f.w << ",\"h\":" << f.h;
    if(probe) out<<",\"d\":"<<f.d;
    out<<",\"data\":[";
    V mean{}; double maxC=0;
    for(int i=0;i<count;i++){
        const auto c=colors[i];
        for(int k=0;k<3;k++){
            if(!valid[i] || !std::isfinite(c[k]) || c[k]<0) throw std::runtime_error("Invalid irradiance value");
            if(i||k) out<<',';
            out<<c[k];
            maxC=std::max(maxC,c[k]);
        }
        mean=mean+c*(1./count);
    }
    out<<"]}";
    std::cerr<<f.name<<" mean "<<mean.x<<' '<<mean.y<<' '<<mean.z<<" peak channel "<<maxC<<std::endl;
}
}
int main(int argc,char** argv){
    int spp=argc>1?std::stoi(argv[1]):1024, bounces=argc>2?std::stoi(argv[2]):4;
    if(spp<8 || spp>65536 || bounces<0 || bounces>20) throw std::runtime_error("Expected spp 8–65536 and bounces 0–20");
    construct();
    std::filesystem::create_directories("dist/gi");
    std::ofstream out("dist/gi/bake.json.tmp");
    out.exceptions(std::ios::failbit|std::ios::badbit);
    out<<std::fixed<<std::setprecision(4)<<"{\"meta\":{\"samples\":"<<spp<<",\"probeSamples\":"<<4*spp
       <<",\"bounces\":"<<bounces<<",\"basis\":\"linear irradiance/pi; no direct sun\"}";
    int idx=0;
    for(auto& f:fields) bake(out,f,++idx,spp,bounces);
    out<<"}\n";
    out.close();
    std::filesystem::rename("dist/gi/bake.json.tmp","dist/gi/bake.json");
}
